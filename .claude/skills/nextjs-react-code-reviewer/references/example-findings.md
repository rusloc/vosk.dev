# Examples of good findings

Five worked findings: the problem, why it matters, and the fix with code.

**Unnecessary `useEffect` for derived state**

```tsx
// Before
const [filtered, setFiltered] = useState<Item[]>([]);
useEffect(() => {
  setFiltered(items.filter((i) => i.active));
}, [items]);
```

This double-renders on every `items` change and adds state that just mirrors props. Compute during render:

```tsx
const filtered = items.filter((i) => i.active);
```

If profiling shows `filter` is hot, wrap in `useMemo` — but not before.

**Sequential fetches that should parallelize**

```tsx
// In an RSC
const user = await getUser(id);
const orders = await getOrders(id); // doesn't depend on user
const prefs = await getPrefs(id); // doesn't depend on user
```

Three-step waterfall. `Promise.all` cuts it to one round-trip:

```tsx
const [user, orders, prefs] = await Promise.all([
  getUser(id),
  getOrders(id),
  getPrefs(id),
]);
```

**`'use client'` placed too high**

```
app/dashboard/layout.tsx → 'use client'
```

The layout is mostly static — sidebar, header, breadcrumbs. The only interactive piece is a search box. Marking the layout `'use client'` ships the whole tree to the browser and disables RSC benefits below it. Move `'use client'` to a small `<DashboardSearch />` leaf and keep the layout server-rendered.

**O(n²) lookup in render**

```tsx
return rows.map((row) => {
  const owner = users.find((u) => u.id === row.userId);
  return <Row row={row} owner={owner} />;
});
```

With 1k rows × 1k users that's a million comparisons every render. Build the map once:

```tsx
const usersById = useMemo(() => new Map(users.map((u) => [u.id, u])), [users]);
return rows.map((row) => <Row row={row} owner={usersById.get(row.userId)} />);
```

**Server action without input validation**

```ts
"use server";
export async function updateUser(formData: FormData) {
  const id = formData.get("id") as string;
  const role = formData.get("role") as string;
  await db.user.update({ where: { id }, data: { role } });
}
```

The client controls `id` and `role` entirely. A user can submit `role: 'admin'` and elevate themselves. Validate input _and_ check authorization:

```ts
"use server";
import { z } from "zod";

const Input = z.object({
  id: z.string().uuid(),
  role: z.enum(["member", "admin"]),
});

export async function updateUser(formData: FormData) {
  const session = await auth();
  if (!session?.user || session.user.role !== "admin") {
    throw new Error("Unauthorized");
  }
  const parsed = Input.parse(Object.fromEntries(formData));
  await db.user.update({
    where: { id: parsed.id },
    data: { role: parsed.role },
  });
  revalidatePath("/admin/users");
}
```
