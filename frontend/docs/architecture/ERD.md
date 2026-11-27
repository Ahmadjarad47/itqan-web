# ERP101 — نموذج البيانات (مخطط الكيانات والعلاقات ERD)

> المرجع الوحيد: `src/app/domain/models/*.ts`، `src/app/domain/ports/repositories.ts`،
> `src/app/infrastructure/provide-infrastructure.ts`،
> `src/app/infrastructure/persistence/local-storage.repository.ts`.
> كل ما في هذا الملف مأخوذ من الكود كما هو في شجرة العمل الحالية، ولا شيء فيه مُفترض.

## 1. واقع التخزين (اقرأ هذا أولاً)

ERP101 هو بناء **واجهة أمامية فقط بـ Angular 22**. **لا توجد قاعدة بيانات على خادم**، ولا يُرسل النظام أي طلبات HTTP.
"قاعدة البيانات" هي **18 مجموعة JSON في `localStorage` داخل المتصفح**، تقف خلف منفذ مستودع (Repository port)،
بحيث يمكن استبدالها لاحقاً بمحوّل HTTP دون تعديل أي شيء خارج طبقة البنية التحتية.

| الجانب | التنفيذ |
|---|---|
| المنفذ (Port) | `abstract class Repository<T extends Entity>`: `getAll()`، `save()`، `saveMany()`، `remove(id)` |
| المحوّل (Adapter) | `LocalStorageRepository<T>`: مصفوفة واحدة لكل مجموعة، بالمفتاح `erp101.v2.<collection>` |
| المفتاح الأساسي | `id: EntityId` (نص `string`)، يُولَّد بـ `newId(prefix)` ← `<prefix>-<8 محارف ست عشرية من UUID>` |
| المفاتيح الأجنبية | حقول `EntityId` عادية. **لا يفرض التخزين أي تكامل مرجعي.** الحذف المتسلسل يتم في الكود (انظر §5) |
| البيانات الأولية | أول استدعاء `getAll()` على مجموعة فارغة يستورد `seed/seed-data.ts` عند الحاجة ويحفظها |
| الكتابة | تفاؤلية: تُحدَّث حالة الـ signal أولاً، ثم تُجمَّع عمليات الكتابة وتُفرَّغ عند `requestIdleCallback` أو `pagehide` أو `visibilitychange` |
| البيانات المضمَّنة | كثير من "الجداول الفرعية" هي **مصفوفات داخل مستند JSON الأب** (مُعلَّمة بـ *مضمَّن* أدناه)، وليست مجموعات مستقلة |
| مفاتيح أخرى | `erp101.company` (ملف الشركة)، `erp101.user` (المستخدم المسجَّل دخوله بشكل محاكى)، `erp101.theme` (تفضيل الواجهة)، `erp101.v2.draft.<formKey>` (مسودات النماذج غير المُرسلة المحفوظة تلقائياً عبر الموجّه `appDraft`) |

### المجموعات ← المستودعات ← الكيانات

| مفتاح localStorage | رمز المستودع | الكيان (واجهة TS) | بادئة المعرّف |
|---|---|---|---|
| `erp101.v2.projects` | `ProjectRepository` | `Project` | `p-` |
| `erp101.v2.nodes` | `BomNodeRepository` | `BomNode` | `n-` |
| `erp101.v2.materials` | `MaterialRepository` | `Material` | `m-` |
| `erp101.v2.movements` | `StockMovementRepository` | `StockMovement` | `mv-` |
| `erp101.v2.suppliers` | `SupplierRepository` | `Supplier` | `s-` |
| `erp101.v2.purchases` | `PurchaseRepository` | `PurchaseRequest` | `pr-` |
| `erp101.v2.workstations` | `WorkstationRepository` | `Workstation` | (من البيانات الأولية فقط) |
| `erp101.v2.operations` | `OperationRepository` | `RoutingOperation` | `op-` |
| `erp101.v2.departments` | `DepartmentRepository` | `Department` | (من البيانات الأولية فقط) |
| `erp101.v2.employees` | `EmployeeRepository` | `Employee` | `u-` |
| `erp101.v2.tasks` | `TaskRepository` | `WorkTask` | `t-` |
| `erp101.v2.roles` | `RoleRepository` | `Role` | `r-` |
| `erp101.v2.customFields` | `CustomFieldRepository` | `CustomFieldDefinition` | `cf-` |
| `erp101.v2.programs` | `ProgramRepository` | `Program` | `prog-` |
| `erp101.v2.models` | `ProjectModelRepository` | `ProjectModel` | `mdl-` |
| `erp101.v2.warehouses` | `WarehouseRepository` | `Warehouse` | `wh-` |
| `erp101.v2.catalogOptions` | `CatalogOptionRepository` | `CatalogOption` | `opt-` |
| `erp101.v2.requisitions` | `RequisitionRepository` | `Requisition` | `rq-` |

لا تحتوي مخازن `Workstation` و`Department` على دوال إنشاء، لذا تأتي من البيانات الأولية فقط.

---

## 2. مخطط الكيانات والعلاقات الكامل

الاصطلاحات: `PK` = `id`؛ `FK` = حقل `EntityId` يشير إلى مجموعة أخرى؛
"قابل للفراغ" يعني أن نوع TS هو `EntityId | null`. الكيانات التي تنتهي أسماؤها بـ `_embedded`
هي مصفوفات مخزّنة داخل مستند الأب، ورُسمت كجداول لتظهر العلاقات بوضوح.

```mermaid
erDiagram
    %% ===== الهيكل التنظيمي =====
    PROGRAM ||--o{ PROJECT : "يضم (programId، قابل للفراغ)"
    PROJECT ||--o{ PROJECT_MODEL : "له نماذج (projectId)"
    PROJECT_MODEL ||--|{ SERIAL_UNIT_embedded : "units[]"

    %% ===== شجرة المنتج (BOM) =====
    PROJECT ||--|| BOM_NODE : "rootNodeId (المستوى 0)"
    PROJECT ||--o{ BOM_NODE : "يملك (projectId)"
    BOM_NODE ||--o{ BOM_NODE : "parentId (تكراري)"
    EMPLOYEE |o--o{ BOM_NODE : "ownerId (قابل للفراغ)"
    BOM_NODE ||--o{ ATTACHMENT_embedded : "attachments[]"
    BOM_NODE ||--o{ MATERIAL_ASSIGNMENT_embedded : "materials[]"
    MATERIAL ||--o{ MATERIAL_ASSIGNMENT_embedded : "materialId"

    %% ===== مسار الإنتاج =====
    BOM_NODE ||--o{ ROUTING_OPERATION : "nodeId"
    WORKSTATION |o--o{ ROUTING_OPERATION : "workstationId (قابل للفراغ)"
    DEPARTMENT |o--o{ ROUTING_OPERATION : "departmentId (قابل للفراغ)"
    DEPARTMENT ||--o{ WORKSTATION : "departmentId"
    ROUTING_OPERATION ||--o{ OPERATION_INPUT_embedded : "inputs[]"
    ROUTING_OPERATION ||--o{ CONSUMABLE_USAGE_embedded : "consumables[]"
    MATERIAL ||--o{ CONSUMABLE_USAGE_embedded : "materialId"

    %% ===== المشتريات =====
    PROJECT |o--o{ PURCHASE_REQUEST : "projectId (قابل للفراغ)"
    BOM_NODE |o--o| PURCHASE_REQUEST : "nodeId (قابل للفراغ، طلب واحد لكل مكون)"
    MATERIAL |o--o{ PURCHASE_REQUEST : "materialId (طلب توريد)"
    WAREHOUSE |o--o{ PURCHASE_REQUEST : "warehouseId (الوجهة)"
    SUPPLIER |o--o{ PURCHASE_REQUEST : "supplierId (المورد المعتمد)"
    PURCHASE_REQUEST ||--|{ PURCHASE_STAGE_embedded : "stages[10]"
    PURCHASE_STAGE_embedded ||--o{ ATTACHMENT_embedded : "attachments[]"
    PURCHASE_REQUEST ||--o{ SUPPLIER_CONTACT_embedded : "contacts[]"
    PURCHASE_REQUEST ||--o{ SUPPLIER_QUOTE_embedded : "quotes[]"
    PURCHASE_REQUEST ||--|| MCDM_MATRIX_embedded : "mcdm"
    MCDM_MATRIX_embedded ||--|{ MCDM_CRITERION_embedded : "criteria[]"
    SUPPLIER ||--o{ SUPPLIER_CONTACT_embedded : "supplierId"
    SUPPLIER ||--o{ SUPPLIER_QUOTE_embedded : "supplierId"

    %% ===== المستودعات والمخزون =====
    WAREHOUSE |o--o{ WAREHOUSE : "parentId (مستودع فرعي)"
    EMPLOYEE |o--o{ WAREHOUSE : "managerId (قابل للفراغ)"
    WAREHOUSE ||--o{ SHELF_embedded : "shelves[]"
    CATALOG_OPTION |o--o{ MATERIAL : "categoryId (list=category)"
    CATALOG_OPTION |o--o{ MATERIAL : "natureId (list=nature)"
    MATERIAL ||--o{ STOCK_LOCATION_embedded : "locations[]"
    WAREHOUSE ||--o{ STOCK_LOCATION_embedded : "warehouseId"
    SHELF_embedded |o--o{ STOCK_LOCATION_embedded : "shelfId (قابل للفراغ)"
    MATERIAL ||--o{ ATTACHMENT_embedded : "specFiles[]"
    MATERIAL ||--o{ STOCK_MOVEMENT : "materialId"
    WAREHOUSE |o--o{ STOCK_MOVEMENT : "warehouseId"
    SUPPLIER |o--o{ STOCK_MOVEMENT : "supplierId"
    PURCHASE_REQUEST |o--o{ STOCK_MOVEMENT : "purchaseId"
    REQUISITION |o--o{ STOCK_MOVEMENT : "requisitionId"
    STOCK_MOVEMENT ||--o{ ATTACHMENT_embedded : "attachments[]"
    DEPARTMENT |o--o{ REQUISITION : "departmentId"
    PROJECT |o--o{ REQUISITION : "projectId"
    WAREHOUSE |o--o{ REQUISITION : "warehouseId"
    REQUISITION ||--|{ REQUISITION_LINE_embedded : "lines[]"
    MATERIAL ||--o{ REQUISITION_LINE_embedded : "materialId"

    %% ===== الأشخاص والصلاحيات والمهام =====
    DEPARTMENT ||--o{ EMPLOYEE : "departmentId"
    ROLE ||--o{ EMPLOYEE : "roleId"
    DEPARTMENT ||--o{ WORK_TASK : "departmentId"
    EMPLOYEE ||--o{ WORK_TASK : "assigneeId"
    EMPLOYEE |o--o{ WORK_TASK : "createdById (المدير)"
    PROJECT |o--o{ WORK_TASK : "projectId"
    BOM_NODE |o--o{ WORK_TASK : "nodeId"
    ROUTING_OPERATION |o--o{ WORK_TASK : "operationId (kind=operation)"
    PURCHASE_REQUEST |o--o{ WORK_TASK : "purchaseId (kind=purchase)"
    WORK_TASK ||--o{ TASK_PROGRESS_ENTRY_embedded : "progress[]"
    WORK_TASK ||--|{ TASK_EVENT_embedded : "history[]"
    WORK_TASK ||--o{ TASK_MESSAGE_embedded : "messages[]"
    EMPLOYEE ||--o{ TASK_MESSAGE_embedded : "authorId"

    %% ===== الحقول الديناميكية =====
    CUSTOM_FIELD_DEFINITION ||--o{ BOM_NODE : "customFields{defId: value}"
    CUSTOM_FIELD_DEFINITION ||--o{ SUPPLIER : "customFields"
    CUSTOM_FIELD_DEFINITION ||--o{ PURCHASE_REQUEST : "customFields"
    CUSTOM_FIELD_DEFINITION ||--o{ MATERIAL : "customFields"
    CUSTOM_FIELD_DEFINITION ||--o{ ROUTING_OPERATION : "customFields"

    PROGRAM {
        string id PK
        string code
        string name
        string description
        date createdAt
    }
    PROJECT {
        string id PK
        string code
        string name
        string customer
        string programId FK "قابل للفراغ"
        string rootNodeId FK "عقدة المستوى 0"
        number productionQuantity "1 على الأقل"
        date dueDate
        enum status "planning|active|on-hold|completed"
        date createdAt
    }
    PROJECT_MODEL {
        string id PK
        string projectId FK
        string code "مثال AM.101"
        string name
        string description
        date createdAt
    }
    SERIAL_UNIT_embedded {
        string id PK
        string serial "مثال AM.101-1"
        enum status "planned|in-production|testing|delivered"
        string note
    }
    BOM_NODE {
        string id PK
        string projectId FK
        string parentId FK "null يعني الجذر"
        string code "هرمي مثل ATL-2.3.1"
        string name
        string description
        enum discipline "mechanical|electrical|electronic|pneumatic|hydraulic|software|other"
        string ownerId FK "موظف، قابل للفراغ"
        number quantity "لكل وحدة من الأب"
        enum unit "pcs|kg|m|m2|l|set|pack"
        string image "data URL، قابل للفراغ"
        enum decision "make|buy|null"
        number purchaseUnitPrice "قابل للفراغ"
        json customFields "اختياري"
        date createdAt
    }
    MATERIAL_ASSIGNMENT_embedded {
        string materialId FK
        number quantity
    }
    ATTACHMENT_embedded {
        string id PK
        string name
        number size
        enum kind "drawing2d|model3d|quality|document"
        datetime uploadedAt
    }
    WORKSTATION {
        string id PK
        string code
        string name
        number hourlyRate
        string departmentId FK
    }
    ROUTING_OPERATION {
        string id PK
        string nodeId FK
        number sequence "بخطوات 10"
        string name
        string description
        enum location "internal|company|external"
        string subcontractor
        number externalUnitCost
        string workstationId FK "قابل للفراغ"
        string departmentId FK "قابل للفراغ"
        number companyHourlyRate
        date earliestStart
        date latestFinish
        number plannedHours
        number actualHours
        number setupMinutes
        number runMinutesPerUnit
        string instructions
        boolean completed
        boolean onTime
        date actualFinish "قابل للفراغ"
        string delayReason
        enum progressMode "percent|quantity"
        number progressPercent
        number completedQuantity
        enum qcStatus "pending|passed|rejected"
        string qcNote
        number reworkSequence "قابل للفراغ"
        boolean consumablesPosted
        json customFields "اختياري"
    }
    OPERATION_INPUT_embedded {
        enum kind "material|component|operation"
        string refId "مفتاح أجنبي متعدد الأشكال"
        number quantity
    }
    CONSUMABLE_USAGE_embedded {
        string materialId FK
        number quantity "لكل وحدة منتَجة"
    }
    SUPPLIER {
        string id PK
        string name
        string category
        number rating "من 1 إلى 5"
        string contactPerson
        string phone
        string email
        string city
        json customFields "اختياري"
    }
    PURCHASE_REQUEST {
        string id PK
        string number "PR-YYYY-NNN"
        string title
        string projectId FK "قابل للفراغ"
        string nodeId FK "قابل للفراغ"
        string materialId FK "قابل للفراغ، طلب توريد"
        string warehouseId FK "قابل للفراغ"
        number quantity
        enum unit
        enum priority "normal|high|urgent"
        string supplierId FK "قابل للفراغ، يحدده MCDM"
        number unitPrice "قابل للفراغ"
        date eta "قابل للفراغ"
        date revisedEta "قابل للفراغ"
        enum qualityResult "passed|failed|null"
        string correctiveAction
        json customFields "اختياري"
        date createdAt
    }
    PURCHASE_STAGE_embedded {
        enum key "10 مراحل مرتبة"
        boolean done
        date date "قابل للفراغ"
        date startDate "قابل للفراغ"
        string note
    }
    SUPPLIER_CONTACT_embedded {
        string id PK
        string supplierId FK
        date contactedAt
        enum channel "email|phone|whatsapp|visit|portal|other"
        date expectedReplyDate "قابل للفراغ"
        string note
        boolean replied
    }
    SUPPLIER_QUOTE_embedded {
        string id PK
        string supplierId FK
        number unitPrice
        number leadTimeDays
        string note
        date receivedAt "قابل للفراغ"
        enum channel
        number shippingCost
        string paymentTerms
        string warranty
        date validUntil "قابل للفراغ"
    }
    MCDM_MATRIX_embedded {
        json scores "quoteId ثم criterionId ثم درجة 0..10"
    }
    MCDM_CRITERION_embedded {
        string id PK
        string name
        number weight "نسبة مئوية"
    }
    WAREHOUSE {
        string id PK
        string code "فريد دون حساسية لحالة الأحرف، يُتحقق منه في التطبيق"
        string name
        string address
        string managerId FK "موظف، قابل للفراغ"
        string phones
        string parentId FK "مستودع، قابل للفراغ"
        date createdAt
    }
    SHELF_embedded {
        string id PK
        string code
        string name
    }
    CATALOG_OPTION {
        string id PK
        enum list "category|nature"
        string name
        string code "بأحرف كبيرة، يُستخدم في ترميز المواد"
    }
    MATERIAL {
        string id PK
        string code "مثال RAW-MEC-0007"
        string name
        enum kind "raw|consumable|purchased"
        enum unit
        number unitCost "مشتق من سجل التقييم"
        number stock "مجموع المواقع"
        number minStock
        number maxStock
        string categoryId FK "قابل للفراغ"
        string natureId FK "قابل للفراغ"
        enum costMethod "fifo|average"
        json margin "type amount|percent و value"
        string notes
        json customFields "اختياري"
        date createdAt
    }
    STOCK_LOCATION_embedded {
        string warehouseId FK
        string shelfId FK "قابل للفراغ"
        number quantity
    }
    STOCK_MOVEMENT {
        string id PK
        string materialId FK
        enum type "receipt|issue|consumption|adjustment|transfer|writeoff"
        number quantity "بإشارة: موجب وارد وسالب صادر"
        string reference
        datetime at "وقت التسجيل"
        date date "تاريخ العملية"
        string warehouseId FK "قابل للفراغ"
        string shelfId FK "قابل للفراغ"
        number unitCost "قابل للفراغ"
        number sellPrice "قابل للفراغ"
        enum source "supply|invoice|opening|return|other|null"
        string documentNo
        string supplierId FK "قابل للفراغ"
        string purchaseId FK "قابل للفراغ"
        string requisitionId FK "قابل للفراغ"
        date expiryDate "قابل للفراغ"
        string transferId "يربط طرفي المناقلة"
    }
    REQUISITION {
        string id PK
        string number "MR-YYYY-NNN أو MRP-... أو رقم ورقي"
        enum origin "system|paper"
        string departmentId FK "قابل للفراغ"
        string requester "نص حر"
        string projectId FK "قابل للفراغ"
        date requestDate
        date dueDate
        string warehouseId FK "قابل للفراغ"
        enum status "new|preparing|ready|delivered|cancelled"
        string notes
        date deliveredAt "قابل للفراغ"
    }
    REQUISITION_LINE_embedded {
        string id PK
        string materialId FK
        number quantity
        string note
    }
    DEPARTMENT {
        string id PK
        string name
        string icon
    }
    EMPLOYEE {
        string id PK
        string name
        string title
        string departmentId FK
        string roleId FK
        string email
        boolean active
    }
    ROLE {
        string id PK
        string name
        string description
        string color
        json permissions "مصفوفة Permission"
        boolean system "دور مدمج لا يُحذف"
    }
    WORK_TASK {
        string id PK
        string number "TSK-NNN"
        enum kind "operation|purchase|custom"
        string projectId FK "قابل للفراغ"
        string nodeId FK "قابل للفراغ"
        string operationId FK "قابل للفراغ"
        string purchaseId FK "قابل للفراغ"
        enum purchaseStage "مفتاح مرحلة، قابل للفراغ"
        string title
        string description
        string createdById FK "قابل للفراغ"
        json chatReadAt "userId إلى وقت آخر قراءة"
        string departmentId FK
        string assigneeId FK
        date start
        date end
        string notes
        enum status "sent|accepted|rejected|active|completed"
        boolean archived
        boolean seenByAssignee
        enum rejectReason "time|department|other|null"
        string rejectNote
        number targetQuantity
        datetime createdAt
    }
    TASK_PROGRESS_ENTRY_embedded {
        string id PK
        datetime at
        number completedQuantity
        boolean qualityOk
        string note
    }
    TASK_EVENT_embedded {
        enum status
        datetime at
        string note
    }
    TASK_MESSAGE_embedded {
        string id PK
        string authorId FK
        datetime at
        string text
    }
    CUSTOM_FIELD_DEFINITION {
        string id PK
        enum entity "bomNode|supplier|purchase|material|operation"
        string label
        enum type "text|textarea|number|date|select|multiselect|checkbox|url"
        boolean required
        json options "مصفوفة نصوص"
        string placeholder
        string unit
        number order
        boolean active
        boolean showInList
    }
```

---

## 3. مخططات فرعية حسب المجال

### 3.1 الهيكل التنظيمي وشجرة المنتج

يذكر التعليق في `program.ts` الهيكل: الشركة ← البرنامج ← المشروع ← النموذج ← الوحدة التسلسلية.
`CompanyProfile {code, name}` **ليس مجموعة بيانات**، بل كائن تفضيلات واحد في `erp101.company`.

```mermaid
erDiagram
    COMPANY_PROFILE_pref ||--o{ PROGRAM : "جذر المخطط (ليس مفتاحاً أجنبياً)"
    PROGRAM ||--o{ PROJECT : programId
    PROJECT ||--o{ PROJECT_MODEL : projectId
    PROJECT_MODEL ||--|{ SERIAL_UNIT_embedded : "units[]"
    PROJECT ||--|| BOM_NODE : rootNodeId
    BOM_NODE ||--o{ BOM_NODE : parentId
    BOM_NODE ||--o{ ROUTING_OPERATION : "nodeId (decision=make)"
    BOM_NODE |o--o| PURCHASE_REQUEST : "nodeId (decision=buy)"
```

قواعد شجرة المنتج من `domain/rules/bom-tree.ts` و`bom.store.ts`:
- المستوى يُحسب من العمق (`path(id).length - 1`)، لذا لا حد لعدد المستويات. عناوين المستويات: 0 = المنتج النهائي، 1 = المكونات الرئيسية، 2 = المكونات الفرعية، 3 فما فوق = أجزاء تفصيلية.
- `quantityPerEndProduct(id)` هو حاصل ضرب `quantity` على طول المسار، باستثناء الجذر.
- حجم الدفعة = `project.productionQuantity × quantityPerEndProduct(node)`.
- اقتراح رمز الابن: تحت الجذر مباشرة `<بادئة الجذر>-<n>`، وما دون ذلك `<رمز الأب>.<n>`.
- يُنشأ الجذر بـ `decision: 'make'` و`quantity: 1` و`unit: 'pcs'`.

### 3.2 تجميعة المشتريات

```mermaid
erDiagram
    PURCHASE_REQUEST ||--|{ PURCHASE_STAGE_embedded : "stages (ترتيب ثابت)"
    PURCHASE_REQUEST ||--o{ SUPPLIER_CONTACT_embedded : "جهات التواصل في RFQ"
    PURCHASE_REQUEST ||--o{ SUPPLIER_QUOTE_embedded : quotes
    PURCHASE_REQUEST ||--|| MCDM_MATRIX_embedded : mcdm
    MCDM_MATRIX_embedded ||--|{ MCDM_CRITERION_embedded : criteria
    MCDM_MATRIX_embedded ||--o{ SUPPLIER_QUOTE_embedded : "الدرجات مفهرسة بـ quote.id"
    SUPPLIER ||--o{ SUPPLIER_QUOTE_embedded : supplierId
    SUPPLIER ||--o{ SUPPLIER_CONTACT_embedded : supplierId
    SUPPLIER |o--o{ PURCHASE_REQUEST : "supplierId (الفائز)"
```

هناك ثلاثة أنواع من طلبات الشراء في جدول واحد، ويُميَّز بينها بالمفاتيح الأجنبية المعبّأة:

| النوع | `projectId` | `nodeId` | `materialId` / `warehouseId` | يُنشأ من |
|---|---|---|---|---|
| جزء مُشترى من شجرة المنتج | معبّأ | معبّأ | null | `SourcingUseCase.decide(node,'buy')` |
| شراء مستقل | null | null | null | `PurchaseListPage` |
| طلب توريد للمستودعات | null | null | معبّأ | `SupplyRequestsPage` |

معايير MCDM الافتراضية (`mcdm.ts`): السعر 35، الجودة 30، مدة التوريد 20، موثوقية المورد 15.

### 3.3 المستودعات والمخزون

```mermaid
erDiagram
    WAREHOUSE |o--o{ WAREHOUSE : parentId
    WAREHOUSE ||--o{ SHELF_embedded : "shelves[]"
    MATERIAL ||--o{ STOCK_LOCATION_embedded : "locations[]"
    STOCK_LOCATION_embedded }o--|| WAREHOUSE : warehouseId
    STOCK_LOCATION_embedded }o--o| SHELF_embedded : shelfId
    MATERIAL ||--o{ STOCK_MOVEMENT : materialId
    CATALOG_OPTION |o--o{ MATERIAL : "categoryId / natureId"
    REQUISITION ||--|{ REQUISITION_LINE_embedded : "lines[]"
    REQUISITION_LINE_embedded }o--|| MATERIAL : materialId
    REQUISITION |o--o{ STOCK_MOVEMENT : requisitionId
    PURCHASE_REQUEST |o--o{ STOCK_MOVEMENT : purchaseId
```

القيم المشتقة (تُحسب في الكود، وتُخزَّن أيضاً حيث ذُكر):
- `Material.stock` مُخزَّن، ويُعاد ضبطه دائماً إلى `totalQuantity(locations)` بعد كل حركة.
- `Material.unitCost` مُخزَّن، ويُحدَّث من `buildLedger(movements, costMethod)` (دفعات FIFO أو المتوسط المرجح) بعد كل حركة أو تغيير لطريقة التكلفة.
- **المناقلة** تكتب سطري `STOCK_MOVEMENT` (−الكمية في المصدر، +الكمية في الوجهة) يشتركان في `transferId` واحد.
- عند الصرف تُخزَّن التكلفة الفعلية المحمَّلة (`unitCost = issuedCost / qty`) على سطر الحركة.
- مستوى المخزون: `empty | low | ok | over` مقارنةً بـ `minStock` / `maxStock`.

### 3.4 الصلاحيات والمهام

```mermaid
erDiagram
    ROLE ||--o{ EMPLOYEE : roleId
    DEPARTMENT ||--o{ EMPLOYEE : departmentId
    DEPARTMENT ||--o{ WORKSTATION : departmentId
    EMPLOYEE ||--o{ WORK_TASK : assigneeId
    EMPLOYEE |o--o{ WORK_TASK : createdById
    WORK_TASK }o--o| ROUTING_OPERATION : operationId
    WORK_TASK }o--o| PURCHASE_REQUEST : purchaseId
    WORK_TASK }o--o| BOM_NODE : nodeId
    WORK_TASK }o--o| PROJECT : projectId
    WORK_TASK ||--o{ TASK_MESSAGE_embedded : messages
    WORK_TASK ||--o{ TASK_PROGRESS_ENTRY_embedded : progress
    WORK_TASK ||--|{ TASK_EVENT_embedded : history
```

`Role.permissions` مصفوفة من قيم `Permission` النصية العشرين المعرَّفة في `rbac.ts`، ولا يوجد جدول صلاحيات.
الدور `ADMIN_ROLE_ID = 'r-admin'` يحصل دائماً على `ALL_PERMISSIONS` عند التحميل ولا يمكن تعديله.

---

## 4. القوائم المعدودة (نطاقات القيم)

| القائمة | القيم | مكان التعريف |
|---|---|---|
| `Unit` | pcs، kg، m، m2، l، set، pack | `common.ts` |
| `Discipline` | mechanical، electrical، electronic، pneumatic، hydraulic، software، other | `discipline.ts` |
| `ProjectStatus` | planning، active، on-hold، completed | `project.ts` |
| `SerialUnitStatus` | planned، in-production، testing، delivered | `program.ts` |
| `SourcingDecision` | make، buy (أو null) | `bom-node.ts` |
| `AttachmentKind` | drawing2d، model3d، quality، document | `attachment.ts` |
| `MaterialKind` | raw، consumable، purchased | `inventory.ts` |
| `CostMethod` | fifo، average | `inventory.ts` |
| `StockMovementType` | receipt، issue، consumption، adjustment، transfer، writeoff | `inventory.ts` |
| `ReceiptSource` | supply، invoice، opening، return، other | `inventory.ts` |
| `CatalogList` | category، nature | `inventory.ts` |
| `RequisitionStatus` | new، preparing، ready، delivered، cancelled | `inventory.ts` |
| `PurchaseStageKey` | technicalInfo ← marketResearch ← rfqSent ← optionsPresented ← mcdmDecision ← poCreated ← leadTime ← delivered ← qualityControl ← warehouseReceipt | `purchase.ts` |
| `PurchasePriority` | normal، high، urgent | `purchase.ts` |
| `ContactChannel` | email، phone، whatsapp، visit، portal، other | `purchase.ts` |
| `QualityResult` | passed، failed | `purchase.ts` |
| `OperationLocation` | internal، company، external | `routing.ts` |
| `OperationInputKind` | material، component، operation | `routing.ts` |
| `QcStatus` | pending، passed، rejected | `routing.ts` |
| `ProgressMode` | percent، quantity | `routing.ts` |
| `TaskKind` | operation، purchase، custom | `task.ts` |
| `TaskStatus` | sent، accepted، rejected، active، completed | `task.ts` |
| `RejectReason` | time، department، other | `task.ts` |
| `CustomFieldEntity` | bomNode، supplier، purchase، material، operation | `custom-field.ts` |
| `CustomFieldType` | text، textarea، number، date، select، multiselect، checkbox، url | `custom-field.ts` |
| `Permission` | dashboard.view، projects.view، projects.manage، bom.edit، bom.decide، costing.view، costing.simulate، procurement.view، procurement.manage، suppliers.manage، inventory.view، inventory.manage، warehouses.manage، production.view، routing.edit، tasks.manage، tasks.own، admin.roles، admin.users، admin.fields | `rbac.ts` |

---

## 5. قواعد التكامل المطبَّقة في الكود (لا توجد قيود قاعدة بيانات)

| القاعدة | المكان |
|---|---|
| حذف مكون من الشجرة يحذف شجرته الفرعية كاملة وعمليات مساره ومهامه. طلب الشراء المرتبط **يُحذف إن لم تكتمل أي مرحلة منه**، وإلا **يُفصل** (`nodeId`/`projectId` ← null) | `ProjectSetupUseCase.removeComponent` |
| حذف مشروع يحذف الشجرة الفرعية للجذر (كما سبق)، ثم نماذجه، ثم المشروع نفسه | `ProjectSetupUseCase.removeProject` |
| تغيير القرار من `buy` إلى `make`/null يحذف طلب الشراء المرتبط فقط إن لم يبدأ، أما الطلب الذي بدأ فيبقى | `SourcingUseCase.decide` |
| طلب شراء واحد على الأكثر لكل مكون (خريطة `byNode`؛ و`decide('buy')` يعيد استخدام الطلب الموجود) | `PurchaseStore.byNode`، `SourcingUseCase` |
| حذف مستودع يعيد ربط مستودعاته الفرعية بأب المستودع المحذوف | `WarehouseStore.remove` |
| لا يمكن لمستودع أن يصبح سلفاً لنفسه | `WarehouseStore.update` |
| رمز المستودع فريد (دون حساسية لحالة الأحرف) | `WarehouseStore.isCodeTaken` (يتحقق منه نموذج الإدخال) |
| الأدوار المدمجة (`system: true`) لا تُحذف، وصلاحيات دور المدير ثابتة | `RoleStore.remove`، `RoleStore.setPermissions` |
| حذف عرض سعر يحذف درجاته في MCDM، ويفرّغ `supplierId`/`unitPrice` إن كان هو الفائز | `PurchaseStore.removeQuote` |
| إضافة عرض سعر تجعل جهة تواصل ذلك المورد في RFQ بحالة `replied` | `PurchaseStore.addQuote` |
| درجات MCDM محصورة بين 0 و10 | `PurchaseStore.setScore` |
| كمية الإنتاج 1 على الأقل | `ProjectStore.setProductionQuantity`، `ProjectSetupUseCase.create` |
| يمكن التحقق من الحقول المخصصة الإلزامية الفعّالة بـ `missingRequiredFields()` | `custom-field.ts` |
| السجلات القديمة تُطبَّع عند التحميل (الحقول الجديدة الناقصة تأخذ قيماً افتراضية، واسم `warehouse` القديم يُحوَّل إلى معرّف مستودع) | دوال `normalize()` في كل مخزن |

ما لا يُفرض في أي مكان: وجود المفتاح الأجنبي فعلاً (المعرّفات المعلّقة تُحل إلى `undefined` وتعرض الواجهة "—")، وتفرّد رموز المشاريع ومكونات الشجرة والمواد. تدعم `InventoryStore.findByCode` تحذيرات التكرار في معالج إنشاء المادة، لكنها لا تمنعه.
