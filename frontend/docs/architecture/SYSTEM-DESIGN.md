# ERP101: تصميم النظام (System Design)

> **الحالة:** مسودة أولى للمراجعة · **التاريخ:** 2026-11-16
> **المخططات:** [`docs/diagrams/erp101-system-design.drawio`](../diagrams/erp101-system-design.drawio). افتحه في [app.diagrams.net](https://app.diagrams.net) من **File ← Open from ← Device**. يذكر كل قسم هنا الصفحةَ التي تخصه في الملف.
> **وثائق مرتبطة:** [`ERD.md`](ERD.md) (نموذج البيانات) · [`ERD.dbml`](ERD.dbml) (الجداول العلائقية) · [`WORKFLOW.md`](WORKFLOW.md) (سير العمل والصلاحيات) · [`erp101-database.drawio`](../diagrams/erp101-database.drawio) (كل الجداول)

---

## 1. السياق والأهداف

ERP101 نظام ERP صناعي يغطي المشاريع وشجرة المنتج (BOM)، وقرار التصنيع أو الشراء، والمشتريات بمراحلها العشر، والمستودعات، والإنتاج، والمهام، والصلاحيات.

اليوم يعمل النظام **واجهةً أمامية فقط**، وكل بياناته محفوظة داخل متصفح كل مستخدم. هذا كافٍ للعرض والتجربة، لكنه لا يصلح للعمل الحقيقي:

| المشكلة اليوم | الأثر |
|---|---|
| البيانات في `localStorage` لكل متصفح | لا يرى موظفان البيانات نفسها، ومسح المتصفح يمسحها، وحدّها نحو 5 MB |
| لا يوجد تسجيل دخول، وأي شخص يبدّل المستخدم من القائمة | الصلاحيات شكلية ويمكن تجاوزها |
| المرفقات تحفظ الاسم والحجم فقط، والصور data URL داخل السجلات | الملفات الهندسية لا تُحفظ فعلاً، والسجلات تتضخم |
| كل منطق العمل (الحذف المتسلسل، مراحل الشراء، تكلفة FIFO) في المتصفح | يمكن التلاعب به، ولا ضمان للتكامل عند تعدد المستخدمين |
| تحميل كل البيانات عند الإقلاع | لا يتحمّل نمو البيانات |

**الهدف:** نظام متعدد المستخدمين يعمل على **سيرفر داخل الشركة**، بالمكوّنات التالية:

- **الواجهة:** Angular، وهي الواجهة الحالية بعد تعديلات محدودة.
- **الخادم:** API بـ .NET.
- **قاعدة البيانات:** PostgreSQL.
- **التخزين المؤقت والأحداث الفورية:** Redis.
- **الملفات:** تخزين ملفات حقيقي.
- **الدخول:** حسابات داخل النظام.

### 1.1 متطلبات غير وظيفية (افتراضات تُراجَع مع العميل)

| البند | الافتراض |
|---|---|
| المستخدمون | حتى 200 حساب، و50 مستخدماً متزامناً |
| البيانات | عشرات المشاريع، وعشرات آلاف المكوّنات والحركات سنوياً، وملفات هندسية حتى 200 MB للملف |
| التوفر | ساعات عمل المصنع؛ التوقف المخطط مقبول ليلاً |
| زمن الاستجابة | أقل من 300 ms لـ 95% من الطلبات داخل الشبكة المحلية |
| النسخ الاحتياطي | يومي، ويُحتفظ به 30 يوماً، مع نسخة خارج السيرفر. RPO 24 ساعة وRTO 4 ساعات |
| اللغة | العربية (RTL) كما هي اليوم |

---

## 2. الوضع الحالي
*الصفحة 1 في ملف المخططات: «1. الوضع الحالي»*

الواجهة مبنية بمعمارية سداسية (ports and adapters). هذه نقطة قوة، لأن طبقة التخزين معزولة خلف واجهة واحدة.

```
features/ (الصفحات)  ──►  application/ (stores + use cases + queries)  ──►  domain/ (models + rules + ports)
                                                                                    ▲
                               infrastructure/ (LocalStorageRepository + seed) ─────┘ تطبّق الـ ports
```

| الطبقة | ما فيها | ملاحظات للترحيل |
|---|---|---|
| `domain/` | النماذج، و`rules/` (bom-tree، cost-rollup، purchase-flow، stock-costing، task-flow، mcdm…)، و`ports/repositories.ts` | الـ port `Repository<T>` غير متزامن (`getAll/save/saveMany/remove`)، ويوجد 18 port |
| `application/state` | 17 store مبنية على Signals، وقاعدتها `EntityStore<T>` | التعديلات متزامنة ومتفائلة (fire-and-forget) بلا معالجة أخطاء، والمعرّفات تُولَّد في المتصفح (`newId`) |
| `application/use-cases` | ProjectSetup، Sourcing، PurchaseWorkflow، Production، TaskWorkflow، Warehouse | تنسّق عدة stores، وهي المنطق الذي ينتقل إلى الخادم |
| `application/bootstrap.ts` | يحمّل كل الـ stores قبل أول عرض | يجب أن يصبح تحميلاً عند الحاجة |
| `infrastructure/` | `LocalStorageRepository<T>` واحد لكل المجموعات، و`provide-infrastructure.ts`، وبيانات أولية | **نقطة الاستبدال**: نضيف `HttpRepository<T>` هنا |
| `core/auth` | `permission.guard.ts`، و`can.directive.ts`، و`SessionStore` (مستخدم مُحاكى) | تُستبدل بجلسة حقيقية مبنية على التوكن |

تتسرّب الطبقات خارج حدودها في ثلاثة أماكن يجب إصلاحها:

- `core/layout/shell.ts` يستورد `clearLocalStorageData`.
- `shared/ui/form-draft` يستورد `STORAGE_NAMESPACE`.
- الـ features تستدعي الـ stores مباشرة في نحو 138 موضعاً.

---

## 3. النظام المستهدف

### 3.1 السياق (C4 مستوى 1)
*الصفحة 2: «2. السياق»*

يتعامل مع النظام عبر المتصفح كلٌّ من:

- المدير (Admin).
- مدير المشاريع والمهندسين.
- المشتريات.
- أمين المستودع.
- مشرف الإنتاج.
- الموظف المنفّذ للمهام.

**لا توجد أنظمة خارجية في المرحلة الأولى.** يُترك خياران لاحقاً: إرسال بريد للموردين (RFQ)، وربط نظام محاسبة.

### 3.2 الحاويات (C4 مستوى 2)
*الصفحة 3: «3. الحاويات»*

| الحاوية | التقنية | المسؤولية |
|---|---|---|
| **Reverse proxy** | Nginx | إنهاء TLS، وتقديم ملفات Angular الثابتة، وتوجيه `/api/*` و`/hubs/*` للـ API، وضغط gzip/brotli، وحد لحجم الطلب |
| **Web (SPA)** | Angular 22 | الواجهة الحالية، تُبنى مرة واحدة كملفات ثابتة |
| **API** | ASP.NET Core 10 | REST `/api/v1`، وSignalR `/hubs/notifications`، والدخول، والتحقق من الصلاحيات، وكل منطق العمل |
| **Background jobs** | Hangfire داخل عملية الـ API، ومخزنه PostgreSQL | المهام المجدولة والمؤجلة (تنبيهات التأخير، النسخ الاحتياطي، إعادة حساب نماذج القراءة، تنظيف الملفات اليتيمة) |
| **Database** | PostgreSQL 17 | مصدر الحقيقة لكل البيانات |
| **Cache & messaging** | Redis 7 | التخزين المؤقت، وصلاحيات الجلسات، وbackplane لـ SignalR، والأقفال الموزعة، وتحديد معدل الطلبات |
| **Object storage** | MinIO (متوافق مع S3) | الملفات الهندسية والمرفقات والصور |
| **Logs** | Seq + Serilog | سجلات منظّمة وتتبع الطلبات |

### 3.3 قرارات المعمارية (ADR مختصر)

| # | القرار | السبب | البديل المرفوض |
|---|---|---|---|
| 1 | **Modular monolith**: API واحد مقسّم داخلياً بالمجالات السبعة | فريق صغير ونشر على سيرفر واحد، ومعاملات قاعدة البيانات تبقى محلية (مثل استلام شراء ← حركة مخزون ← إقفال مرحلة) | Microservices: تعقيد تشغيل بلا فائدة بهذا الحجم |
| 2 | **PostgreSQL** | مجانية وتعمل في Docker على Linux، وفيها `jsonb` للحقول المخصصة، وCTE تعاودية لشجرة المنتج | SQL Server: تكلفة ترخيص |
| 3 | **REST + SignalR** | REST بسيط وقابل للتخزين المؤقت، وSignalR للمحادثة والإشعارات | GraphQL: لا حاجة لمرونة الاستعلام الآن |
| 4 | **ASP.NET Core Identity + JWT** | حسابات داخل النظام كما طُلب، والمستخدم هو `Employee` نفسه | SSO/AD: ممكن لاحقاً كمزوّد إضافي دون تغيير الصلاحيات |
| 5 | **MinIO للملفات** | داخل الشركة ومتوافق مع S3، فينتقل للسحابة لاحقاً دون تغيير الكود | التخزين في قاعدة البيانات: يضخّمها ويبطئ النسخ الاحتياطي |
| 6 | **الخادم مصدر الحقيقة لمنطق العمل** | الأمان والتكامل مع تعدد المستخدمين | إبقاء المنطق في المتصفح: يمكن تجاوزه |
| 7 | **إبقاء Angular والـ ports الحالية** | الترحيل يتم بتبديل الـ adapter فقط دون إعادة كتابة الواجهة | إعادة بناء الواجهة |
| 8 | **Docker Compose على سيرفر واحد** | بسيط وكافٍ لـ 50 مستخدماً متزامناً | Kubernetes: فائض عن الحاجة on-prem |

---

## 4. تصميم الخادم (.NET)
*الصفحة 4: «4. الطبقات»*

### 4.1 هيكل الحل (Clean Architecture)

```
src/
  Erp101.Domain/          الكيانات وقواعد العمل (منقولة من src/app/domain/rules)
  Erp101.Application/     الأوامر والاستعلامات (handlers) + الواجهات + التحقق (FluentValidation)
  Erp101.Infrastructure/  EF Core (Npgsql) + Redis + MinIO + Identity + Hangfire
  Erp101.Api/             endpoints + SignalR hubs + middleware + DI
tests/
  Erp101.Domain.Tests/  Erp101.Application.Tests/  Erp101.Api.IntegrationTests/ (Testcontainers)
```

- **Domain** لا يعتمد على شيء. هنا تُعاد كتابة القواعد الموجودة اليوم في TypeScript:
  - مراحل الشراء العشر وشروطها.
  - FIFO والمتوسط المرجح.
  - حساب الكمية التراكمية في الشجرة.
  - انتقالات حالة المهمة.
  - مصفوفة MCDM.
- **Application** تقابل الـ use cases الحالية واحداً بواحد. مثال: `PurchaseWorkflowUseCase.toggleStage` يقابله الأمر `CompletePurchaseStage` (وعكسه `ReopenPurchaseStage`). كل أمر يعمل داخل معاملة واحدة.
- **Infrastructure** تحتوي:
  - `DbContext` واحداً، مع `schema` لكل مجال (`org`، `bom`، `production`، `procurement`، `inventory`، `people`، `custom`).
  - تطبيقات `ICacheService` و`IFileStorage` و`IDistributedLock`.
- **Api** تستخدم Minimal APIs مجمّعة حسب المجال، وفيها:
  - `ProblemDetails` للأخطاء.
  - API versioning.
  - OpenAPI لتوليد عميل TypeScript.

### 4.2 قواعد مشتركة

- **المعرّفات:** `uuid` يُولّده الخادم (UUIDv7، مرتّب زمنياً). أثناء الترحيل يُحفظ المعرّف القديم (`p-1a2b3c4d`) في عمود `legacy_id` للربط.
- **التزامن:** optimistic concurrency عبر عمود `xmin` في PostgreSQL. يُرسل كـ `ETag` ويُعاد في `If-Match`، فإذا عدّل شخصان السجل نفسه يتلقى الثاني `412` ويُطلب منه التحديث.
- **التدقيق (Audit):** جدول `audit_log` يسجّل من غيّر ماذا ومتى (القيم قبل وبعد بصيغة `jsonb`)، عبر EF Core interceptor.
- **الحذف:** الحذف المتسلسل المعرّف في `ProjectSetupUseCase` (الشجرة الفرعية، المسارات، المهام، طلبات الشراء غير المبدوءة) ينفّذه أمر واحد في معاملة واحدة. السجلات المالية والحركات لا تُحذف بل تُعكس.

---

## 5. نموذج البيانات

التفصيل الكامل في [`ERD.dbml`](ERD.dbml): 36 جدولاً في 7 مجالات. قواعد التحويل من المجموعات الحالية:

| اليوم (localStorage) | في PostgreSQL |
|---|---|
| 18 مجموعة `erp101.v2.*` | جدول لكل مجموعة (`projects`، `bom_nodes`، `purchase_requests`…) |
| مصفوفات مضمّنة (`stages[]`، `quotes[]`، `contacts[]`، `messages[]`، `locations[]`، `lines[]`…) | جداول فرعية بمفتاح أجنبي، لأنه يُستعلم عنها ويُحدَّث كل عنصر فيها وحده |
| `customFields` | عمود `jsonb` مع فهرس GIN |
| `role.permissions[]` | جدول `role_permissions`، ويبقى نصّ الصلاحية كما هو (`procurement.manage`) |
| `chatReadAt` | جدول `task_chat_reads` |
| صور data URL داخل السجل | ملف في MinIO، والسجل يحفظ `file_id` فقط |
| `Attachment` (بيانات وصفية فقط) | جدول `files` (المفتاح في MinIO، الاسم، الحجم، النوع، hash، من رفعه) + جداول ربط |
| لا مفاتيح أجنبية ولا قيود | مفاتيح أجنبية، و`UNIQUE` (رمز المستودع بلا حساسية حالة عبر `citext`)، و`CHECK` (الكمية ≥ 1، الدرجة 0..10) |

### 5.1 الفهارس المهمة

| الجدول | الفهرس | السبب |
|---|---|---|
| `bom_nodes` | `(project_id, parent_id)` | بناء الشجرة، مع CTE تعاودية للشجرة الفرعية |
| `stock_movements` | `(material_id, business_date)` | تقييم المخزون بـ FIFO والمتوسط |
| `work_tasks` | `(assignee_id, status) WHERE NOT archived` | صفحة «مهامي» |
| `purchase_requests` | `node_id UNIQUE WHERE node_id IS NOT NULL` | قاعدة «طلب شراء واحد على الأكثر لكل مكوّن» |

---

## 6. تصميم الـ API

- **الأساس:** `https://erp.<company>.local/api/v1`.
- **الصيغة:** JSON بأسماء camelCase مطابقة لنماذج TypeScript الحالية، حتى لا تتغير الواجهة.
- **الترقيم:** `?page=1&pageSize=50&sort=-createdAt&q=...`، ويُعاد `{ items, total }`.
- **الأخطاء:** `application/problem+json` مع `errors` لكل حقل، ورسائل عربية.
- **الإجراءات:** الإجراءات التي تمثّل منطق عمل endpoints مستقلة وليست `PUT` عاماً.

| المجال | أمثلة الموارد والإجراءات |
|---|---|
| الدخول | `POST /auth/login`، `POST /auth/refresh`، `POST /auth/logout`، `GET /me` (المستخدم وصلاحياته) |
| الهيكل التنظيمي | `GET/POST /programs`، `GET/POST /projects` (ينشئ الجذر تلقائياً)، `DELETE /projects/{id}` (حذف متسلسل)، `POST /models/{id}/units:generate` |
| شجرة المنتج | `GET /projects/{id}/tree`، `POST /nodes`، `PATCH /nodes/{id}`، `DELETE /nodes/{id}`، `POST /nodes/{id}:decide` (`make`/`buy`) |
| الإنتاج | `GET /nodes/{id}/operations`، `POST /operations/{id}:progress`، `POST /operations/{id}:qc` (رفض يعيد العمل إلى تسلسل محدد) |
| المشتريات | `GET /purchases`، `POST /purchases/{id}/stages/{key}:complete`، `POST /purchases/{id}/quotes`، `PUT /purchases/{id}/mcdm`، `POST /purchases/{id}:receive` |
| المستودعات | `GET /materials`، `POST /movements` (وارد، صرف، إتلاف)، `POST /transfers` (حركتان في معاملة واحدة)، `POST /requisitions/{id}:issue` |
| المهام | `GET /tasks?mine=true`، `POST /tasks`، `POST /tasks/{id}:accept`، `:reject`، `:progress`، `POST /tasks/{id}/messages` |
| الإدارة | `/roles`، `/users`، `/custom-fields` |
| الملفات | `POST /files:upload-url`، `POST /files/{id}:complete`، `GET /files/{id}:download-url` |
| نماذج القراءة | `GET /dashboard`، `GET /projects/{id}/costing`، `GET /notifications` |

---

## 7. الأمان والصلاحيات
*الصفحة 6: «6. مسارات أساسية»، المسار (أ)*

1. **الدخول:** يرسل المستخدم البريد وكلمة المرور إلى `POST /auth/login`. يردّ الخادم بـ:
   - **access token** (JWT صالح 15 دقيقة) يُحفظ في ذاكرة التطبيق فقط.
   - **refresh token** (صالح 7 أيام، يتغيّر مع كل استخدام) في cookie من نوع `HttpOnly; Secure; SameSite=Strict`.
2. **الصلاحيات:** تتحول الصلاحيات العشرون الموجودة في `domain/models/rbac.ts` إلى ASP.NET Core **policies** بالأسماء نفسها. كل endpoint يعلن صلاحيته، مثل `.RequireAuthorization("procurement.manage")`.
   - لا تُوضع الصلاحيات داخل الـ JWT حتى يسري تعديل الدور فوراً. تُقرأ مجموعة صلاحيات المستخدم من Redis (`perm:{userId}`، مدة 10 دقائق)، وتُمسح عند تعديل الدور أو المستخدم.
   - الدور المدمج `r-admin` يملك كل الصلاحيات دائماً، كما هو اليوم.
3. **الواجهة:** تبقى `permission.guard.ts` و`*appCan` لتحسين التجربة، لكن الخادم هو من يرفض فعلاً.
4. **حماية إضافية:**
   - HTTPS إلزامي، بشهادة داخلية من الشركة.
   - كلمات مرور بسياسة Identity، وقفل الحساب بعد 5 محاولات فاشلة.
   - تحديد معدل الطلبات على `/auth/*`.
   - رؤوس أمان من Nginx (CSP، HSTS).
   - لا CORS، لأن الواجهة والـ API على نفس النطاق.
5. **إزالة** تبديل المستخدم من الـ shell، و`erp101.user` من التخزين.

---

## 8. Redis: ماذا نخزّن فيه

| الاستخدام | المفتاح | المدة | ملاحظة |
|---|---|---|---|
| صلاحيات المستخدم | `perm:{userId}` | 10 دقائق | يُمسح عند تعديل الدور |
| refresh tokens الملغاة | `rt:revoked:{jti}` | حتى انتهاء التوكن | تسجيل الخروج وتغيير كلمة المرور |
| نماذج القراءة الثقيلة | `dash:{roleId}`، `cost:{projectId}` | 5 دقائق | يُمسح بحدث عند تغيّر البيانات المؤثرة |
| backplane لـ SignalR | — | — | ضروري لو شغّلنا أكثر من نسخة API |
| قفل موزّع | `lock:stock:{materialId}`، `lock:purchase:{id}` | 30 ثانية | يمنع ترحيل حركة مخزون أو مرحلة شراء مرتين بالتزامن |
| تحديد معدل الطلبات | `rl:{ip}` | دقيقة | على مسارات الدخول |

**قاعدة:** Redis ليس مصدر حقيقة. أي بيانات فيه يمكن فقدانها وإعادة بنائها من PostgreSQL.

---

## 9. الملفات والمرفقات
*الصفحة 6، المسار (ج)*

1. تطلب الواجهة `POST /files:upload-url` مع الاسم والحجم والنوع، فيتحقق الخادم من:
   - الصلاحية.
   - الامتداد، حسب `ATTACHMENT_RULES` الموجودة.
   - الحجم، بحد 200 MB.
2. يردّ الخادم بـ **presigned URL** صالح 10 دقائق، فيرفع المتصفح الملف **مباشرة إلى MinIO** دون المرور بالـ API.
3. تستدعي الواجهة `POST /files/{id}:complete`، فيسجّل الخادم الملف ويربطه بالمكوّن أو المرحلة أو الحركة.
4. **التنزيل** يتم برابط موقّع مؤقت. الصور المصغّرة تُولَّد في الخلفية (Hangfire).
5. ملفات رُفعت ولم تُربط خلال 24 ساعة يحذفها job ليلي.

---

## 10. التحديث الفوري (SignalR)

hub واحد `/hubs/notifications`، ومجموعات حسب المستخدم والقسم والمهمة:

| الحدث | من يستقبله |
|---|---|
| `task.assigned` / `task.statusChanged` | المكلَّف ومن أنشأ المهمة |
| `task.message` | المشاركون في محادثة المهمة. يحل محل حساب الرسائل داخل سجل المهمة |
| `purchase.stageCompleted` | من يملك `procurement.view` |
| `stock.low` | من يملك `inventory.manage` |
| `entity.changed` (نوع ومعرّف) | كل المتصلين، لتحديث القوائم المفتوحة دون إعادة تحميل الصفحة |

الإشعارات تُحفظ أيضاً في جدول `notifications` (مقروء أو غير مقروء)، حتى لا تضيع إذا كان المستخدم غير متصل.

---

## 11. المهام الخلفية (Hangfire)

| المهمة | التوقيت |
|---|---|
| تنبيه العمليات والمهام المتأخرة (`latestFinish` و`dueDate`) | كل ساعة |
| تنبيه انخفاض المخزون تحت `minStock` | بعد كل حركة صرف، ويومياً |
| النسخ الاحتياطي لـ PostgreSQL وMinIO | يومياً 02:00 |
| تنظيف الملفات اليتيمة | يومياً |
| توليد الصور المصغّرة | عند رفع صورة |

لوحة Hangfire على `/jobs`، للمدير فقط.

---

## 12. تعديلات الواجهة (Angular)

1. **`HttpRepository<T>`** في `infrastructure/persistence/` يطبّق الـ port نفسه `Repository<T>`، ويُربط بدل `LocalStorageRepository` في `provide-infrastructure.ts`. بقية التطبيق لا يتغير في المرحلة الأولى.
2. **`provideHttpClient`** مع interceptor يضيف التوكن، ويجدده عند الرد بـ `401`، ويحوّل `ProblemDetails` إلى toast عربي عبر `core/feedback`.
3. **صفحة دخول** و`AuthService`، ويُستبدل `SessionStore` المُحاكى بمستخدم من `GET /me`.
4. **الكتابة:** تتحول عمليات `EntityStore` من fire-and-forget إلى «تحديث متفائل ثم تأكيد أو تراجع عند الخطأ». الإجراءات التي فيها منطق عمل تستدعي endpoints الإجراءات بدل حفظ السجل كاملاً.
5. **التحميل:** يتوقف `bootstrap.ts` عن تحميل كل شيء. البيانات المرجعية الصغيرة (الأدوار، الأقسام، المستودعات، القوائم) تُحمّل عند الإقلاع، والباقي عند فتح الصفحة مع الترقيم.
6. **SignalR client** (`@microsoft/signalr`) يحدّث الـ stores عند وصول `entity.changed`، ويغذّي الإشعارات والمحادثة.
7. **عميل API مولّد** من OpenAPI (`openapi-typescript`) حتى تبقى الأنواع متطابقة مع الخادم.
8. **إصلاح التسريبات الثلاث** المذكورة في §2.

---

## 13. النشر داخل الشركة
*الصفحة 5: «5. النشر»*

سيرفر Linux واحد (Ubuntu 24.04 LTS)، والمواصفات المقترحة 8 vCPU و32 GB RAM و1 TB SSD، مع قرص منفصل أو NAS للنسخ الاحتياطي.

```yaml
# docker-compose.yml (مختصر)
services:
  nginx:    { image: nginx:1.27,        ports: ["443:443", "80:80"], volumes: [./web:/usr/share/nginx/html:ro, ./certs:/etc/nginx/certs:ro] }
  api:      { image: erp101/api:1.0,    depends_on: [postgres, redis, minio], environment: [ConnectionStrings__Db, Redis__Url, Minio__Endpoint] }
  postgres: { image: postgres:17,       volumes: [pgdata:/var/lib/postgresql/data] }
  redis:    { image: redis:7,           command: redis-server --appendonly yes, volumes: [redisdata:/data] }
  minio:    { image: minio/minio,       command: server /data --console-address :9001, volumes: [miniodata:/data] }
  seq:      { image: datalust/seq,      volumes: [seqdata:/data] }
```

- **الشبكات:** المنفذ الوحيد المفتوح للشبكة المحلية هو 443 على Nginx، و80 يحوّل إلى 443. بقية الحاويات على شبكة Docker داخلية فقط. لوحة MinIO وSeq عبر Nginx بمسارات للمدير فقط.
- **البناء والإصدار:** CI يبني صورتين (الـ API، وملفات Angular الثابتة) ويضع عليهما الرقم نفسه، ثم يُطبَّق الإصدار على السيرفر بـ `docker compose pull && docker compose up -d`. الـ migrations تعمل تلقائياً عند الإقلاع عبر EF Core migration bundle.
- **النسخ الاحتياطي:**
  - `pg_dump` يومي مضغوط.
  - `mc mirror` لـ MinIO.
  - النسخ تُنقل إلى NAS، ويُحتفظ بها 30 يوماً.
  - **اختبار استعادة شهري** على جهاز آخر.
- **المراقبة:**
  - `/health` (PostgreSQL، Redis، MinIO).
  - Seq للسجلات، مع تنبيه على الأخطاء.
  - مقاييس OpenTelemetry، تُضاف لاحقاً إلى Grafana عند الحاجة.

---

## 14. خطة الترحيل
*الصفحة 7: «7. خارطة الترحيل»*

| المرحلة | العمل | معيار الانتهاء |
|---|---|---|
| **0. الأساس** | هيكل الحل .NET، وEF Core migrations من `ERD.dbml`، وDocker Compose للتطوير، وCI | `docker compose up` يشغّل قاعدة فارغة والـ API و`/health` |
| **1. الدخول والصلاحيات** | Identity وJWT والأدوار والصلاحيات العشرون وسياسات الـ endpoints، وصفحة الدخول في Angular | لا يمكن فتح أي صفحة دون دخول، والصلاحيات تُفرض في الخادم |
| **2. القراءة** | `GET` لكل المجموعات، و`HttpRepository` للقراءة، والترقيم | الواجهة تعرض بيانات الخادم |
| **3. الكتابة ومنطق العمل** | نقل الـ use cases الستة إلى أوامر في الخادم، مع المعاملات والتزامن والتدقيق | كل سيناريوهات `WORKFLOW.md` تعمل بين مستخدمين على جهازين |
| **4. الملفات والتحديث الفوري** | MinIO وpresigned URLs، وترحيل الصور من data URL، وSignalR للمحادثة والإشعارات | رفع ملف هندسي 100 MB، ومحادثة فورية بين مستخدمين |
| **5. ترحيل البيانات** | زر «تصدير JSON» في الواجهة الحالية، وأداة `erp101-import` تقرأه وتحوّل المعرّفات وتحفظ `legacy_id` | استيراد بيانات العرض الحالية دون فقد |
| **6. الإطلاق** | السيرفر، والشهادة، والنسخ الاحتياطي، واختبار الحمل (50 مستخدماً متزامناً)، والتدريب | تشغيل فعلي في المصنع |

---

## 15. المخاطر

| الخطر | التخفيف |
|---|---|
| ازدواج منطق العمل بين TypeScript وC# | الخادم هو المرجع، والواجهة تحتفظ فقط بما يلزم للعرض الفوري. اختبارات قبول مشتركة مبنية على سيناريوهات `WORKFLOW.md` |
| تعارض التعديلات بين المستخدمين | ETag/`xmin` وإشعار `entity.changed` |
| سيرفر واحد يعني نقطة فشل واحدة | نسخ احتياطي يومي مختبر، و`restart: unless-stopped`، وخطة استعادة موثّقة (RTO 4 ساعات) |
| حجم الملفات الهندسية | رفع مباشر إلى MinIO وحد للحجم ومراقبة مساحة القرص |
| التحميل الكامل الحالي عند الإقلاع | ترقيم وتحميل عند الحاجة في المرحلة 2 |
