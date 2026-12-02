"""fops: the single control node for the Microsoft Foundry showcases.

Every Foundry call (model, Content Understanding, management reads) goes through fops.foundry. Paid and write
calls run only after a plan was printed and its digest passed back with --go, inside a per-run spend cap, and each one
is appended to the project's ledger. Project specifics live in fops.toml next to the project, not here.
"""
