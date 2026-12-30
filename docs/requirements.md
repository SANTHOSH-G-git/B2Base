# Requirements
## Roles
- Super admin: manages distributors and their admins, sees platform reports and audit logs.
- Distributor admin: manages own products, photos, categories, stock, buyers, orders, invoices.
- Buyer: browses own distributor's catalogue, uses cart, places orders, views invoices.

## Rules
- Each distributor sees only its own data; the tenant ID comes from the session.
- Order: PLACED > APPROVED > PACKED > SHIPPED > DELIVERED. Cancel allowed before shipping.
- Stock is reserved on placing, released on cancel, deducted on shipping.
- Invoice is created on approval; prices and tax are frozen when ordered.

## Out of scope
Email, SMS, payment gateways.

## Success measures
- No overselling under concurrent orders.
- No cross-distributor access.
- A mentor can run the system from the README.
