"""The one door to Microsoft Foundry. Every call any showcase makes to Azure goes through this module.

- Endpoints come from env names in fops.toml; nothing is hard-coded and nothing is printed.
- Auth is Entra only: an Azure CLI token for the project's tenant (FOUNDRY_TENANT_ID; doctor checks
  FOUNDRY_SUBSCRIPTION_ID against the profile), from an isolated CLI profile (AZURE_CONFIG_DIR, default ~/.azure-foundry). No API keys.
- Free reads (token check, deployments, CU defaults, analyzer lookups) run any time.
- Paid and write calls (Responses, CU analyze, CU analyzer create, CU defaults update) run only when the CLI built this
  object with allow_paid=True (after --go <digest>), only inside the ledger's spend cap, and each one is appended to the
  ledger.
- Retries and timeouts are set here once: 2 SDK retries (they already honour Retry-After on an HTTP 429), 60 s per HTTP
  call, 5 min per analyze operation. On top, a throttled call (HTTP 429 left after the SDK's retries, or a CU operation
  that failed on its model deployment's rate limit, e.g. gpt-4.1 at 10K TPM) is retried up to 4 more times, waiting the
  service's Retry-After or 20 / 40 / 60 / 60 s. Each throttled attempt is a ledger line: an HTTP 429 counts 0 (refused
  before any work), a failed operation counts at its worst case. A call that finished but can't be priced counts at
  the cap's remaining room.
"""

from __future__ import annotations

import os
import re
import time
from pathlib import Path
from typing import Any, Callable

from fops.config import Project
from fops.ledger import Ledger
from fops.prices import Prices, UnknownPrice

AI_SCOPE = "https://ai.azure.com/.default"  # project data plane: Responses, deployments (SDK overview, Learn)
CU_SCOPE = "https://cognitiveservices.azure.com/.default"  # Content Understanding REST 2025-11-01 security scheme
RETRIES = 2
HTTP_TIMEOUT_S = 60.0
POLL_INTERVAL_S = 2
OPERATION_TIMEOUT_S = 300
THROTTLE_WAITS_S = (20, 40, 60, 60)  # one wait per extra attempt when the service gives no Retry-After
THROTTLE_WAIT_MAX_S = 120
_THROTTLE = re.compile(r"\b429\b|TooManyRequests|RateLimit|rate limit|Throttl|QuotaExceeded", re.I)


class PaidCallRefused(RuntimeError):
    pass


def use_isolated_profile(project: Project) -> Path:
    """Point this process, and every az it starts, at the project's own Azure CLI profile folder.

    The owner's default profile (~/.azure) holds another work account; it is never read, used or switched.
    AzureCliCredential runs `az account get-access-token` with a copy of os.environ, so it inherits this.
    """
    folder = project.azure_config_dir
    os.environ["AZURE_CONFIG_DIR"] = str(folder)
    return folder


def make_credential(project: Project):
    """Azure CLI sign-in from the isolated profile, pinned to the project's tenant.

    Tenant only: `az account get-access-token` refuses --subscription and --tenant together ("Please specify only
    one of subscription and tenant, not both", found 12-01 on the first real doctor run). The isolated profile holds
    only the Foundry account, so the tenant picks it; doctor checks FOUNDRY_SUBSCRIPTION_ID against the profile.
    Not DefaultAzureCredential: it can't take a tenant for its CLI step (azure-identity 1.27.1 raises on tenant_id).
    """
    from azure.identity import AzureCliCredential

    use_isolated_profile(project)
    return AzureCliCredential(tenant_id=project.require_env("tenant_id"), process_timeout=30)


def as_dict(obj: Any) -> dict[str, Any]:
    if obj is None:
        return {}
    if isinstance(obj, dict):
        return obj
    if hasattr(obj, "as_dict"):
        return obj.as_dict()
    if hasattr(obj, "model_dump"):
        return obj.model_dump(mode="json")
    return dict(obj)


def error_code(exc: BaseException) -> str:
    """Class, HTTP status and service error code only: service messages can echo request content."""
    parts = [type(exc).__name__]
    status = getattr(exc, "status_code", None) or getattr(getattr(exc, "response", None), "status_code", None)
    if status:
        parts.append(str(status))
    code = getattr(getattr(exc, "error", None), "code", None) or getattr(exc, "code", None)
    if isinstance(code, str):
        parts.append(code)
    return " ".join(parts)


def _error_body(exc: BaseException) -> dict[str, Any]:
    try:
        body = getattr(exc, "response", None).json()
    except Exception:  # noqa: BLE001 - no response, no body or not JSON
        return {}
    return body if isinstance(body, dict) else {}


def _error_texts(exc: BaseException) -> list[str]:
    """Codes and messages of the service error and its inner errors. Used to classify only, never printed or logged."""
    out: list[str] = []
    for value in (getattr(getattr(exc, "error", None), "code", None), getattr(exc, "code", None)):
        if isinstance(value, str):
            out.append(value)
    stack: list[Any] = [_error_body(exc).get("error") or {}]
    while stack:
        node = stack.pop()
        if not isinstance(node, dict) or not node:
            continue
        out += [str(node[k]) for k in ("code", "message") if node.get(k)]
        stack += [node.get("innererror") or node.get("innerError"), *(node.get("details") or [])]
    return out


def inner_code(exc: BaseException) -> str | None:
    """The innermost service error code (e.g. DefaultsNotSet under InvalidRequest), or None."""
    node, code = _error_body(exc).get("error") or {}, None
    while isinstance(node, dict) and node:
        code = node.get("code") or code
        node = node.get("innererror") or node.get("innerError") or {}
    return code


def http_status(exc: BaseException) -> int | None:
    return getattr(exc, "status_code", None) or getattr(getattr(exc, "response", None), "status_code", None)


def throttled(exc: BaseException) -> bool:
    return http_status(exc) == 429 or any(_THROTTLE.search(t) for t in _error_texts(exc))


def retry_after_s(exc: BaseException) -> float | None:
    headers = {str(k).lower(): v for k, v in (getattr(getattr(exc, "response", None), "headers", None) or {}).items()}
    for name, scale in (("retry-after-ms", 0.001), ("x-ms-retry-after-ms", 0.001), ("retry-after", 1.0)):
        try:
            value = headers.get(name)
            if value is not None:
                return min(float(value) * scale, THROTTLE_WAIT_MAX_S)
        except (TypeError, ValueError):
            continue
    return None


class Foundry:
    def __init__(
        self,
        project: Project,
        prices: Prices,
        *,
        ledger: Ledger | None = None,
        allow_paid: bool = False,
        credential: Any = None,
        projects_client: Any = None,
        openai_client: Any = None,
        cu_client: Any = None,
    ):
        self.project = project
        self.prices = prices
        self.ledger = ledger
        self.allow_paid = allow_paid
        self._credential = credential
        self._projects = projects_client
        self._openai = openai_client
        self._cu = cu_client
        self._sleep: Callable[[float], None] = time.sleep

    # -- clients (lazy, so offline commands never import or touch Azure) --------------------------------------------
    @property
    def credential(self):
        if self._credential is None:
            self._credential = make_credential(self.project)
        return self._credential

    def projects(self):
        if self._projects is None:
            from azure.ai.projects import AIProjectClient

            self._projects = AIProjectClient(
                endpoint=self.project.require_env("project_endpoint"), credential=self.credential, retry_total=RETRIES
            )
        return self._projects

    def openai(self):
        """The project's OpenAI-compatible client: {project}/openai/v1, token scope https://ai.azure.com/.default."""
        if self._openai is None:
            self._openai = self.projects().get_openai_client(max_retries=RETRIES, timeout=HTTP_TIMEOUT_S)
        return self._openai

    def cu(self):
        if self._cu is None:
            from azure.ai.contentunderstanding import ContentUnderstandingClient

            self._cu = ContentUnderstandingClient(
                endpoint=self.project.require_env("resource_endpoint"),
                credential=self.credential,
                api_version=self.project.cu.get("api_version", "2025-11-01"),
                polling_interval=POLL_INTERVAL_S,
                retry_total=RETRIES,
                connection_timeout=10,
                read_timeout=HTTP_TIMEOUT_S,
            )
        return self._cu

    # -- free, read-only --------------------------------------------------------------------------------------------
    def token_seconds_left(self, scope: str) -> int:
        return int(self.credential.get_token(scope).expires_on - time.time())

    def list_deployments(self) -> list[dict[str, Any]]:
        return [as_dict(d) for d in self.projects().deployments.list()]

    def cu_defaults(self) -> dict[str, Any]:
        """GET {resource}/contentunderstanding/defaults. A resource never PATCHed answers 400 InvalidRequest with the
        inner code DefaultsNotSet; that reads as an empty mapping."""
        from azure.core.exceptions import HttpResponseError

        try:
            return as_dict(self.cu().get_defaults())
        except HttpResponseError as exc:
            if inner_code(exc) == "DefaultsNotSet":
                return {"modelDeployments": {}}
            raise

    def cu_analyzer(self, analyzer_id: str) -> dict[str, Any] | None:
        from azure.core.exceptions import ResourceNotFoundError

        try:
            return as_dict(self.cu().get_analyzer(analyzer_id))
        except ResourceNotFoundError:
            return None

    # -- paid / write -----------------------------------------------------------------------------------------------
    def respond(self, *, stage: str, item: str, key: str, max_usd: float, request: dict[str, Any]) -> dict[str, Any]:
        """One Responses API call. Returns the response as a plain dict. Priced by the deployment name."""
        model = request["model"]

        def call():
            raw = as_dict(self.openai().responses.create(**request))
            return raw, raw.get("usage") or {}

        return self._guarded(stage, item, key, "responses.create", model, max_usd, call,
                             lambda usage: self.prices.response_usd(model, usage))

    def analyze(self, *, stage: str, item: str, key: str, analyzer_id: str, data: bytes, max_usd: float,
                content_type: str = "application/pdf") -> dict[str, Any]:
        """One CU analyzeBinary operation, polled to the end. Returns {result, usage, operation_id}."""

        def call():
            poller = self.cu().begin_analyze_binary(analyzer_id=analyzer_id, binary_input=data, content_type=content_type)
            result = as_dict(poller.result(timeout=OPERATION_TIMEOUT_S))
            usage = as_dict(poller.usage)
            return {"result": result, "usage": usage, "operation_id": poller.operation_id}, usage

        return self._guarded(stage, item, key, "cu.analyze", analyzer_id, max_usd, call, self.prices.cu_usd)

    def create_analyzer(self, *, analyzer_id: str, definition: dict[str, Any], key: str) -> dict[str, Any]:
        """Create or replace a custom analyzer. Learn names no charge for this; it's gated as a write all the same."""

        def call():
            poller = self.cu().begin_create_analyzer(analyzer_id=analyzer_id, resource=definition, allow_replace=True)
            return as_dict(poller.result(timeout=OPERATION_TIMEOUT_S)), {}

        return self._guarded("analyzers", analyzer_id, key, "cu.create_analyzer", analyzer_id, 0.0, call, lambda _: 0.0)

    def update_cu_defaults(self, *, model_deployments: dict[str, str], key: str) -> dict[str, Any]:
        """PATCH {resource}/contentunderstanding/defaults, api-version from fops.toml (merge patch: keys not sent stay
        as they are). Calls no model and costs nothing; gated as a write all the same."""

        def call():
            return as_dict(self.cu().update_defaults(body={"modelDeployments": model_deployments})), {}

        return self._guarded("cu-defaults", "defaults", key, "cu.update_defaults", "defaults", 0.0, call, lambda _: 0.0)

    def _guarded(self, stage: str, item: str, key: str, op: str, target: str, max_usd: float,
                 call: Callable[[], tuple[Any, dict[str, Any]]], cost: Callable[[dict[str, Any]], float]) -> Any:
        if not self.allow_paid or self.ledger is None:
            raise PaidCallRefused(f"{op} on {target} refused: print the plan, then pass its digest with --go")
        entry = {"stage": stage, "item": item, "op": op, "target": target, "key": key}
        for attempt in range(len(THROTTLE_WAITS_S) + 1):
            self.ledger.authorize(max_usd)
            started = time.monotonic()
            try:
                out, usage = call()
                break
            except Exception as exc:
                ms = int((time.monotonic() - started) * 1000)
                is_throttled = throttled(exc)
                refused = http_status(exc) == 429  # refused at the door: no work done, nothing billed
                extra = {"attempt": attempt + 1} if attempt else {}
                self.ledger.record(cost_usd=0.0 if refused else None, worst_usd=max_usd, **entry,
                                   status="throttled" if is_throttled else "error", error=error_code(exc), ms=ms,
                                   **extra)
                if not is_throttled or attempt == len(THROTTLE_WAITS_S):
                    raise
                self._sleep(retry_after_s(exc) or THROTTLE_WAITS_S[attempt])
        ms = int((time.monotonic() - started) * 1000)
        try:
            usd: float | None = cost(usage)
        except (UnknownPrice, KeyError):
            usd = None
        # A finished call fops can't price may have cost more than its estimate (12-03: ten invoices over it), so it
        # counts at the cap's remaining room, and the run stops before the next paid call.
        counted_if_unknown = max(max_usd, self.ledger.cap_usd - self.ledger.spent_usd)
        self.ledger.record(cost_usd=usd, worst_usd=counted_if_unknown, **entry, status="ok", usage=usage, ms=ms)
        return out
