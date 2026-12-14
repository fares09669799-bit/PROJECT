# تقرير تنفيذ مرحلة قاعدة البيانات والأمان الأساسي (DATABASE-PHASE-REPORT.md) — BakeManager V2.0

**تاريخ التنفيذ:** 2026-12-14  
**مشروع Supabase:** `PROJECT` (`zymcgqofhoxwotamfcbm` — PostgreSQL `17.12.0.002` — `us-west-2`)  
**الحالة:** **مكتمل ومتحقق منه (PASSED)**

---

## 1. ملخص ما تم بناؤه وتطبيقه على Supabase

تم إنشاء وتطبيق **10 ترحيلات SQL (`supabase/migrations/`)** مطابقة لتصميم Phase 1.1 (`docs/phase-1/03-database-erd-and-schema.md` و`04-rbac-matrix.md`):

1. `20261214000100_extensions_and_schemas.sql` — تفعيل امتداد `btree_gist` في مخطط `extensions`، وإنشاء مخطط `private` المعزول، ومولد `private.generate_uuid_v7()` المتوافق مع RFC 9562، ودالة `private.set_updated_at()`.
2. `20261214000200_core_org_rbac_tables.sql` — الجداول `1..12` (المؤسسات، المخابز، الفروع، الإعدادات، الملفات، الأدوار الـ 4، الصلاحيات الـ 21، `role_permissions`، `organization_memberships`، `bakery_memberships`، و`branch_memberships`) مع تعبئة الأدوار والصلاحيات النظامية فقط.
3. `20261214000300_products_materials_inventory_transfers.sql` — الجداول `13..21` (`products`, `product_prices` مع قيد منع التداخل `EXCLUDE USING gist`, `raw_materials` بحظر `'sack'` من `base_unit`, `inventory_balances`, `inventory_movements`, `product_inventory_balances`, `product_inventory_movements`, `stock_transfers`, `stock_transfer_items`).
4. `20261214000400_suppliers_purchases_recipes_production.sql` — الجداول `22..29` (`suppliers`, `purchases`, `purchase_items` بفرض `actual_weight_kg > 0` للجوالات, `supplier_payments`, `recipes`, `recipe_items`, `production_batches`, `production_batch_items`).
5. `20261214000500_pos_cash_expenses_sync_audit.sql` — الجداول `30..44` (`devices`, `cash_sessions` بقيد وردية مفتوحة واحدة لكل بنكجي, `sales` بفصل `cash_received_amount` و`bank_transfer_amount`, `sale_items`, `customer_credit_receipts`, `cash_transactions`, `cash_handovers`, `expense_categories`, `employees`, `employee_payments`, `expenses` مرتبطة بـ `employee_payment_id` منعاً للازدواجية, `sync_operations`, `sync_conflicts`, `approvals`, `audit_logs`).
6. `20261214000600_rls_helpers_policies_storage.sql` — دوال `private` الأمنية الخمس، تفعيل **RLS على جميع الجداول الـ 44** بسياسات `TO authenticated`، وإنشاء مخزن `attachments` الخاص (`public = false`) مع سياسات مسار `<organization_id>/<branch_id>/...`.
7. `20261214000700_immutability_triggers_and_helpers.sql` — مزامنة `auth.users -> profiles`، وزنادات منع التعديل والحذف على الدفاتر (`inventory_movements`, `product_inventory_movements`, `cash_transactions`, `audit_logs`, `sales`, `sale_items`)، ومنع حذف الفروع ذات المعاملات، ومحول الوحدات `private.convert_to_base_unit`.
8. `20261214000800_atomic_rpcs_core.sql` — الدوال الذرية `rpc_create_organization`, `rpc_device_heartbeat`, `rpc_upsert_product_price`, `rpc_approve_purchase`, `rpc_record_supplier_payment`, `rpc_post_production_batch`, `rpc_dispatch_transfer`, `rpc_receive_transfer`, `rpc_transfer_employee`.
9. `20261214000900_atomic_rpcs_pos_cash_sync_and_views.sql` — الدوال الذرية `rpc_open_cash_session`, `rpc_close_cash_session`, `rpc_record_expense`, `rpc_record_employee_payment`, `rpc_reject_cash_event`, `rpc_decide_approval`, `rpc_sync_offline_batch`, `rpc_resolve_sync_conflict`، بالإضافة إلى 3 Views تقارير (`WITH (security_invoker = true)`) بتوقيت `Africa/Khartoum`: `v_daily_branch_sales`, `v_branch_connectivity_status`, `v_daily_branch_pnl`.
10. `20261214001000_covering_fk_indexes.sql` — تغطية جميع المفاتيح الأجنبية المركبة ومفاتيح المستخدمين بـ 70 فهرساً إضافياً.

---

## 2. نتائج التحقق والفحص الفعلي على قاعدة البيانات

- **تغطية الجداول والـ RLS:** `public_tables_count = 44`، `rls_enabled_count = 44`، `public_views_count = 3`، `roles_count = 4`، `permissions_count = 21`، `private_bucket_count = 1`.
- **Supabase Performance Advisor:** `0` تحذيرات `unindexed_foreign_keys` بعد تطبيق الترحيل `0010` (`unused_index = 159` طبيعي لخلو قاعدة البيانات من التشغيل الفعلي بعد).
- **Supabase Security Advisor:** `0` أخطاء RLS أو Views أو `search_path`؛ فقط تنبيه `WARN` معلوماتي متوقع بخصوص الـ 17 دالة `public.rpc_*` المقصود استدعاؤها من `authenticated` والمحصنة داخلياً بـ `auth.uid()` و`private.has_permission`.
- **اختبارات SQL المتكاملة (نُفذت وتراجعت عبر `ROLLBACK` دون ترك بيانات اختبار):**
  1. منع ربط `device` بفرع من مؤسسة أخرى عبر `Composite FK` (`foreign_key_violation`).
  2. اعتماد شراء 20 جوال دقيق (`980.000 كجم` فعلي) وتحديث المخزون ومتوسط التكلفة وذمة المورد ذرياً.
  3. ترحيل دفعة إنتاج (خصم `200.000 كجم` دقيق وإضافة `3000` رغيفة صالحة إلى `product_inventory_balances`).
  4. مزامنة دفعة Offline (`SHIFT_OPEN` -> `SALE_CREATE` مختلط `300,000` كاش + `150,000` تحويل بنكي -> `SHIFT_CLOSE` -> `SHIFT_OPEN #2`) والتحقق من حساب `Expected Cash = 310,000.00` (دون إدخال التحويل البنكي) وعودة `already_synced` عند تكرار الإرسال دون خصم مزدوج.
  5. منع `UPDATE` المباشر على `cash_transactions` عبر Trigger الحماية.
  6. التحقق الفعلي تحت `SET LOCAL ROLE anon` و`SET LOCAL ROLE authenticated` من حجب `anon`، وعزل الفروع والمؤسسات، وحصول `bakery_manager` تلقائياً على صلاحية فرع أُنشئ بعد تفويضه.

---

## 3. التكامل مع الواجهة الأمامية (Types & Local Env)

- تم توليد أنواع TypeScript المباشرة من المخطط وحفظها في `src/types/database.types.ts` وربطها بعميل Supabase في `src/services/supabase/client.ts`.
- تم إعداد `.env.local` محلياً بالرابط العام والمفتاح القابل للنشر `VITE_SUPABASE_PUBLISHABLE_KEY` فقط (مستبعد من Git عبر `.gitignore` دون أي `service_role`).
