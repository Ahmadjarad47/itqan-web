# ERP101 — سير عمل النظام والأدوار وتفاعل المكونات

> المرجع الوحيد: `src/app/**` في شجرة العمل الحالية (المسارات، المخازن، حالات الاستخدام، الاستعلامات، قواعد المجال،
> صفحات الوحدات، الأدوار الأولية). يصف هذا الملف فقط سلوكاً موجوداً في الكود.
> نموذج البيانات موجود في [ERD.md](ERD.md).

## 1. نظرة عامة على النظام

ERP101 واجهة أمامية لنظام ERP صناعي (عربية، من اليمين لليسار) مبنية بـ **Angular 22** (مكونات مستقلة،
signals، مسارات تُحمَّل عند الحاجة). تغطي الهندسة (شجرة المنتج BOM)، والتكلفة، والمشتريات، والمستودعات،
ومسارات الإنتاج ومخطط جانت، وتتبع المهام، وإدارة النظام (الأدوار والصلاحيات، المستخدمون، الحقول المخصصة).

لا يوجد خادم خلفي. تسجيل الدخول محاكى: "المستخدم الحالي" هو `Employee` يُختار من الواجهة الرئيسية ويُحفظ في
`localStorage['erp101.user']`. كل البيانات موجودة في `localStorage` داخل المتصفح عبر منفذ المستودع (انظر ERD §1).

### 1.1 المعمارية الطبقية (السداسية)

```mermaid
flowchart TB
    subgraph UI["طبقة العرض (src/app/features, core, shared)"]
        direction LR
        Shell["core/layout/Shell<br/>(القائمة، تبديل المستخدم، الإشعارات)"]
        Guard["core/auth<br/>حارس requirePermission<br/>الموجّه *appCan"]
        Pages["features/*<br/>الصفحات واللوحات والنوافذ"]
        SharedUI["shared/ui + pipes"]
    end

    subgraph APP["طبقة التطبيق (src/app/application)"]
        direction LR
        UC["use-cases/*<br/>ProjectSetup, Sourcing,<br/>PurchaseWorkflow, Production,<br/>TaskWorkflow, Warehouse"]
        Q["queries/*<br/>ProjectInsights, Dashboard,<br/>Notifications, TaskView,<br/>WarehouseReports"]
        Auth["auth/AuthorizationService"]
        Stores["state/* EntityStore&lt;T&gt;<br/>(حالة signals، كتابة تفاؤلية)"]
        Boot["bootstrap.loadApplicationState"]
    end

    subgraph DOM["طبقة المجال (src/app/domain) — مستقلة عن الإطار"]
        direction LR
        Models["models/*<br/>الواجهات والقوائم المعدودة"]
        Rules["rules/*<br/>BomTree, cost-rollup, progress,<br/>purchase-flow, mcdm, task-flow,<br/>stock-costing, dates"]
        Ports["ports/repositories<br/>abstract Repository&lt;T&gt;"]
    end

    subgraph INF["طبقة البنية التحتية (src/app/infrastructure)"]
        direction LR
        LSR["LocalStorageRepository&lt;T&gt;"]
        Seed["seed/* (بيانات تجريبية تُحمَّل عند الحاجة)"]
        Prov["provideInfrastructure()"]
    end

    Browser[("localStorage في المتصفح<br/>erp101.v2.*")]

    Pages --> UC & Q & Stores & Auth
    Shell --> Auth & Q & Stores
    Guard --> Auth
    UC --> Stores & Q & Rules
    Q --> Stores & Rules
    Auth --> Stores
    Stores --> Ports & Rules
    Stores --> Models
    Prov -. يربط المنفذ بالمحوّل .-> Ports
    LSR -. ينفّذ .-> Ports
    LSR --> Browser
    LSR -. عند أول تحميل فقط .-> Seed
    Boot --> Stores
```

### 1.2 تشغيل التطبيق

```mermaid
sequenceDiagram
    autonumber
    participant M as main.ts
    participant C as appConfig
    participant I as provideInfrastructure
    participant B as loadApplicationState
    participant S as 17 مخزن EntityStore
    participant R as LocalStorageRepository
    participant LS as localStorage
    participant SD as seed-data (استيراد عند الحاجة)
    participant RT as Router

    M->>C: bootstrapApplication(App, appConfig)
    C->>I: ربط 18 رمز مستودع بـ LocalStorageRepository(collection)
    C->>B: provideAppInitializer
    B->>S: Promise.all(store.load())
    S->>R: getAll()
    R->>LS: getItem("erp101.v2.<collection>")
    alt توجد بيانات
        LS-->>R: مصفوفة JSON
    else فارغة أو تالفة
        R->>SD: import('./seed/seed-data').seedData()[collection]
        SD-->>R: سجلات تجريبية (مبنية على تاريخ اليوم)
        R->>LS: حفظ (تفريغ وقت الخمول)
    end
    R-->>S: T[]
    S->>S: normalize() لكل سجل (قيم افتراضية للحقول الأحدث)
    B-->>C: كل المخازن جاهزة
    C->>RT: أول تنقل إلى landingUrl() وهو أول رابط في NAVIGATION مسموح للمستخدم
    Note over RT: ثم يجلب PreloadAllModules كل الوحدات المؤجلة في الخلفية
```

يحمّل `InventoryStore.load()` مجموعة الحركات أيضاً (17 مخزناً تغطي 18 مجموعة).

### 1.3 مسار الكتابة (لكل تعديل)

```mermaid
sequenceDiagram
    participant P as صفحة أو حالة استخدام
    participant S as EntityStore
    participant R as LocalStorageRepository
    participant LS as localStorage
    P->>S: insert / modify / removeWhere
    S->>S: تحديث الـ signal (تُعاد رسم الواجهة وتُعاد حسابات الاستعلامات)
    S-)R: save(entity) / remove(id) دون انتظار
    R->>R: تحديث النسخة في الذاكرة ووسم المجموعة بأنها معدّلة
    R-)LS: تفريغ عند requestIdleCallback (500 ms كحد أقصى) أو pagehide أو إخفاء التبويب
```

---

## 2. أدوار المستخدمين والتحكم بالصلاحيات

### 2.1 الأدوار الأولية (`infrastructure/seed/access.seed.ts`)

`VIEW_ALL` = dashboard.view، projects.view، costing.view، procurement.view، inventory.view، production.view.

| معرّف الدور | الاسم | مدمج | الصلاحيات |
|---|---|---|---|
| `r-admin` | مدير النظام | ✔ | **كل الصلاحيات العشرين** (تُعاد له دائماً عند التحميل، ولا يمكن تعديلها) |
| `r-production-manager` | مدير الإنتاج | ✔ | VIEW_ALL + projects.manage، bom.edit، bom.decide، costing.simulate، routing.edit، tasks.manage، tasks.own |
| `r-planner` | مهندس تخطيط | ✘ | VIEW_ALL + bom.edit، routing.edit، tasks.own |
| `r-buyer` | مسؤول المشتريات | ✘ | dashboard.view، projects.view، procurement.view، procurement.manage، suppliers.manage، inventory.view، costing.view |
| `r-storekeeper` | أمين المستودع | ✘ | dashboard.view، inventory.view، inventory.manage، warehouses.manage، procurement.view |
| `r-operator` | موظف إنتاج | ✔ | tasks.own، production.view |

يستطيع المدير إنشاء أدوار إضافية وتعديل صلاحيات الأدوار غير الإدارية (`/admin/roles`). الأدوار المدمجة لا تُحذف.

### 2.2 كيف تُحسب الصلاحية

```mermaid
flowchart LR
    U["SessionStore.user()<br/>(erp101.user، والبديل u-admin<br/>أو أول موظف فعّال)"] --> E[Employee.roleId]
    E --> R["RoleStore.find(roleId)"]
    R --> P["AuthorizationService.permissions()<br/>Set&lt;Permission&gt;"]
    P --> G1["حارس المسار requirePermission<br/>وإلا التحويل إلى /forbidden"]
    P --> G2["الموجّه *appCan<br/>(إظهار أو قالب else)"]
    P --> G3["auth.can() داخل المكونات<br/>(canEdit / canDecide / canSimulate ...)"]
    P --> G4["NotificationsQuery<br/>(تنبيهات حسب الدور)"]
    P --> G5["قائمة الواجهة الرئيسية<br/>(العناصر المسموحة فقط)"]
```

تبديل المستخدم من الواجهة الرئيسية (`SessionStore.switchUser`) أو تعديل دور يعيد تقييم كل شيء فوراً.

### 2.3 خريطة المسارات وبوابات الصلاحيات

```mermaid
flowchart TB
    Root["/ (Shell)"] --> L{{"'' أو ** ← landingUrl()"}}
    Root --> D["/dashboard<br/>dashboard.view"]
    Root --> PJ["/projects<br/>projects.view"]
    PJ --> PJ1["/projects — القائمة والهيكل التنظيمي"]
    PJ --> PJ2["/projects/:projectId — مستكشف الشجرة"]
    PJ --> PJ3["/projects/:projectId/items/:nodeId — تفاصيل المكون"]
    Root --> CO["/costing<br/>costing.view"]
    Root --> PR["/procurement<br/>procurement.view"]
    PR --> PR1["/procurement/requests"]
    PR --> PR2["/procurement/requests/:requestId"]
    PR --> PR3["/procurement/suppliers"]
    Root --> WH["/warehouse<br/>inventory.view<br/>(/inventory يُحوَّل إليه)"]
    WH --> WH1["dashboard"] & WH2["sites/:warehouseId"] & WH3["items"] & WH4["items/:materialId"] & WH5["supply"] & WH6["movements"]
    Root --> PD["/production<br/>production.view"]
    PD --> PD1["pool"] & PD2["routing/:nodeId"] & PD3["gantt"]
    Root --> TK["/tasks"]
    TK --> TK1["manage — tasks.manage"]
    TK --> TK2["mine — tasks.own"]
    Root --> AD["/admin"]
    AD --> AD1["roles — admin.roles"]
    AD --> AD2["users — admin.users"]
    AD --> AD3["fields — admin.fields"]
    Root --> F["/forbidden"]
```

### 2.4 بوابات مستوى الإجراء (داخل الصفحات)

| الصلاحية | ما تتيحه (من استخدامات `*appCan` / `auth.can`) |
|---|---|
| `projects.manage` | إنشاء مشروع وبرنامج، تعديل كمية الإنتاج، تعديل ملف الشركة، إدارة النماذج والوحدات التسلسلية |
| `bom.edit` | إضافة المكونات وتعديلها وحذفها، المرفقات، ربط المواد |
| `bom.decide` | قرار التصنيع / الشراء (MAKE / BUY) للمكون |
| `costing.simulate` | تعديل تكلفة وحدة المواد وأسعار الشراء في صفحة التكلفة |
| `procurement.manage` | إنشاء شراء مستقل، تحريك مراحل الشراء، عروض الأسعار، MCDM، الجودة |
| `suppliers.manage` | إنشاء الموردين وتعديلهم وحذفهم |
| `inventory.manage` | بطاقات المنتجات، حركات الوارد والصادر، المناقلة، الإتلاف، طلبات الاحتياج، طلبات التوريد |
| `warehouses.manage` | إنشاء المستودعات والرفوف وتعديلها، القوائم المنسدلة للفئة والتصنيف |
| `routing.edit` | إنشاء عمليات المسار وتعديلها وحذفها، الإنجاز، فحص الجودة |
| `tasks.manage` | شاشة المدير للمهام، وإنشاء المهام من نافذة مكون الشجرة |
| `tasks.own` | شاشة "مهامي" للموظف وإشعارات المهام الجديدة |
| `admin.*` | الأدوار، المستخدمون، الحقول المخصصة |

---

## 3. سير العمل الشامل من البداية للنهاية

```mermaid
flowchart LR
    A["برنامج / مشروع<br/>يُنشأ مع عقدة المستوى 0"] --> B["بناء شجرة المنتج<br/>(مكونات، ملفات،<br/>مواد خام)"]
    B --> C{"تصنيع أم شراء؟<br/>(bom.decide)"}
    C -- شراء --> D["طلب شراء<br/>يُنشأ تلقائياً<br/>(تدفق من 10 مراحل)"]
    C -- تصنيع --> E["حوض التصنيع<br/>ثم عمليات المسار"]
    D --> F["مراقبة الجودة"]
    F -- مقبول --> G["الاستلام في المستودع<br/>مخزون + purchaseUnitPrice"]
    E --> H["مهام للموظفين<br/>(مهام عمليات)"]
    D --> H2["مهام لمراحل الشراء"]
    H --> I["التقدم / الإنجاز<br/>ثم صرف المستهلكات"]
    G --> J["التكلفة التراكمية من المستوى N إلى 0"]
    I --> J
    I --> K["التقدم التراكمي ثم نسبة المشروع"]
    D --> K
    W["طلبات توريد للمستودعات<br/>(إعادة التعبئة حسب الحد الأدنى والأقصى)"] --> D
    RQ["طلبات الاحتياج"] --> X["صرف من المخزون"]
```

---

## 4. تفاصيل سير العمل

### 4.1 إعداد المشروع والهيكل التنظيمي

الفاعل: مدير الإنتاج أو مدير النظام (`projects.manage`). الصفحات: `ProjectListPage`، `ProjectModelsPanel`، `HierarchyChart`.

```mermaid
sequenceDiagram
    autonumber
    actor PM as مدير الإنتاج
    participant PL as ProjectListPage
    participant PS as ProjectSetupUseCase
    participant BS as BomStore
    participant PJ as ProjectStore
    participant PG as ProgramStore
    participant MS as ProjectModelStore

    opt التجميع تحت برنامج
        PM->>PL: إنشاء برنامج (الرمز، الاسم)
        PL->>PG: create()
    end
    PM->>PL: مشروع جديد (الرمز، الاسم، العميل، البرنامج، الكمية، الموعد، الاختصاص، الصورة)
    PL->>PS: create(draft)
    PS->>BS: createRoot(projectId) بقرار make وكمية 1 ووحدة pcs
    PS->>PJ: create بحالة planning و rootNodeId وكمية إنتاج 1 على الأقل
    PM->>MS: إنشاء نموذج (الرمز المقترح <المشروع>.<n>)
    PM->>MS: addUnits(حتى 50) فتُولَّد الأرقام <النموذج>-1..n بحالة planned
    PM->>MS: setUnitStatus من planned إلى in-production إلى testing إلى delivered
```

ملف الشركة في جذر المخطط التنظيمي هو تفضيل فقط (`ProgramStore.setCompany` ← `erp101.company`).
الدوال `ProgramStore.update/remove` و`ProjectSetupUseCase.removeProject` موجودة في طبقة التطبيق، لكن لا تستدعيها
أي صفحة حالياً.

### 4.2 بناء شجرة المنتج (BOM)

الفاعل: مهندس التخطيط أو مدير الإنتاج (`bom.edit`). الصفحات: `BomExplorerPage` (شجرة ومخطط)، `AddComponentDialog`، `ItemDetailPage`.

```mermaid
flowchart TB
    S([فتح المشروع]) --> T["مستكشف الشجرة: عرض شجري أو مخطط BomDiagram<br/>مع التكلفة costByNode والتقدم progressByNode"]
    T --> A["AddComponentDialog ثم BomStore.addChild(parentId)<br/>الرمز من nextChildCode مثل ATL-2 أو ATL-2.3"]
    A --> D["ItemDetailPage"]
    D --> D1["bom.update: الاسم، الكمية، الوحدة، الاختصاص، المسؤول، الصورة"]
    D --> D2["addAttachments / removeAttachment<br/>(رسم ثنائي الأبعاد · نموذج ثلاثي الأبعاد · جودة)"]
    D --> D3["setMaterials: ربط المواد الخام من المخزون"]
    D --> D4["setCustomField (حقول مخصصة لمكونات الشجرة)"]
    D --> D5["حذف عبر ProjectSetupUseCase.removeComponent"]
    D5 --> X1["حذف عقد الشجرة الفرعية"]
    D5 --> X2["RoutingStore.removeForNodes"]
    D5 --> X3["TaskStore.removeForNodes"]
    D5 --> X4{"هل بدأ الشراء؟"}
    X4 -- لا --> X5["حذف طلب الشراء"]
    X4 -- نعم --> X6["فصل طلب الشراء (nodeId و projectId إلى null)"]
```

### 4.3 قرار التصنيع أو الشراء (`SourcingUseCase.decide`)

الفاعل: صاحب صلاحية `bom.decide`. يُستدعى من `ItemDetailPage`.

```mermaid
flowchart TD
    A["decide(nodeId, decision)"] --> B["bom.update(decision)"]
    B --> C{القرار}
    C -- buy --> D{"هل يوجد طلب شراء للمكون؟"}
    D -- نعم --> E["الإبقاء على الموجود"]
    D -- لا --> F["PurchaseStore.create<br/>العنوان = اسم المكون، الكمية = lotSize(node)<br/>الوحدة = وحدة المكون، أولوية عادية<br/>رقم PR-YYYY-NNN، عشر مراحل فارغة<br/>ومعايير MCDM الافتراضية"]
    C -- "make أو null" --> G{"هل يوجد طلب شراء؟"}
    G -- لا --> H["انتهى، ويظهر المكون في<br/>الإنتاج › حوض التصنيع"]
    G -- نعم --> I{"هل اكتملت أي مرحلة؟"}
    I -- لا --> J["حذف طلب الشراء"]
    I -- نعم --> K["الإبقاء عليه (بدأ فعلاً)"]
```

`lotSize(node) = project.productionQuantity × حاصل ضرب الكميات على المسار تحت الجذر`.

### 4.4 المشتريات: آلة حالات طلب الشراء ذات المراحل العشر

الفاعلون: مسؤول المشتريات (`procurement.manage`، `suppliers.manage`). الصفحات: `PurchaseListPage`، و`PurchaseDetailPage`
مع `ContactsPanel` و`QuotesPanel` و`OptionsReport` و`McdmPanel` و`StageDots`.

نقاط الدخول: (أ) قرار الشراء BUY، (ب) شراء مستقل من `PurchaseListPage` (دون مشروع أو مكون أو مادة)،
(ج) طلب توريد للمستودعات من `SupplyRequestsPage` (يعبّئ `materialId` و`warehouseId`).

القاعدة (`canToggleStage`): المراحل تكتمل **بالترتيب حصراً**. المرحلة المكتملة لا يمكن إعادة فتحها إلا إذا
لم تكن المرحلة التالية مكتملة. ولكل مرحلة شرطها الخاص:

```mermaid
stateDiagram-v2
    direction LR
    [*] --> technicalInfo
    technicalInfo --> marketResearch : اكتملت
    marketResearch --> rfqSent : يتطلب تاريخ بداية البحث startDate
    rfqSent --> optionsPresented : يتطلب مورداً واحداً على الأقل تم التواصل معه
    optionsPresented --> mcdmDecision : يتطلب عرض سعر واحداً على الأقل
    mcdmDecision --> poCreated : يتطلب supplierId أي اعتماد المورد الفائز
    poCreated --> leadTime
    leadTime --> delivered : يتطلب eta
    delivered --> qualityControl
    qualityControl --> warehouseReceipt : يتطلب تسجيل qualityResult
    warehouseReceipt --> Completed : يتطلب qualityResult = passed
    Completed --> [*]
    note right of warehouseReceipt
        إكمالها يستدعي
        PurchaseWorkflowUseCase.receiveIntoWarehouse
    end note
```

يتحقق الحارس من شرط المرحلة عند وسم تلك المرحلة نفسها بأنها مكتملة (مثلاً لا تُغلق `rfqSent` إلا بعد تسجيل
جهة تواصل). الأسهم أعلاه موسومة بشرط إغلاق المرحلة التي يشير إليها السهم.

```mermaid
sequenceDiagram
    autonumber
    actor B as مسؤول المشتريات
    participant PD as PurchaseDetailPage
    participant PS as PurchaseStore
    participant WF as PurchaseWorkflowUseCase
    participant INV as InventoryStore
    participant BS as BomStore

    B->>PD: مشاركة الملفات الفنية (مرفقات المرحلة)
    B->>PS: updateStage(marketResearch, {startDate})
    B->>PS: addContact(المورد، القناة، تاريخ الرد المتوقع)
    B->>PS: addQuote(السعر، مدة التوريد، الشحن، الشروط، الضمان، الصلاحية)
    Note over PS: جهة تواصل هذا المورد تصبح replied = true
    B->>PS: setCriteria / setScore(العرض، المعيار، 0..10)
    Note over PD: evaluateMcdm يحسب درجة مرجحة 0..100 مع الترتيب
    B->>WF: selectQuote(quoteId) فيُعبَّأ supplierId و unitPrice
    B->>PS: update({eta, revisedEta})
    B->>WF: recordQuality(passed أو failed مع الإجراء التصحيحي)
    loop كل مرحلة بالترتيب
        B->>WF: toggleStage(key)
        WF->>WF: حارس canToggleStage (يظهر السبب في رسالة إن رُفض)
        WF->>PS: updateStage(done، التاريخ = اليوم)
    end
    WF->>WF: اكتمال warehouseReceipt يستدعي receiveIntoWarehouse
    alt الطلب يحمل materialId (طلب توريد)
        WF->>INV: receive في تلك البطاقة والمستودع الوجهة بمصدر supply
    else شراء من الشجرة أو مستقل
        WF->>INV: إيجاد بطاقة purchased برمز المكون أو إنشاؤها (متوسط التكلفة، wh-purchased)
        WF->>INV: receive(الكمية، السعر، المصدر supply، رقم المستند = رقم PR)
        WF->>BS: update(node.purchaseUnitPrice = unitPrice)
    end
```

مؤشرات المشتريات المشتقة (`purchase-flow.ts`): `purchaseProgress` = المراحل المكتملة ÷ 10؛
`etaDelayDays`؛ `researchDays`؛ `isContactOverdue`؛ `quoteTotal = unitPrice × qty + shipping`؛
`isIncoming` (صدر أمر الشراء ولم يُسلَّم بعد)؛ `isAwaitingQuotes`.

### 4.5 إدارة المستودعات

الفاعلون: أمين المستودع (`inventory.manage`، `warehouses.manage`). الصفحات تحت `/warehouse`.

#### 4.5.1 البيانات الأساسية

```mermaid
flowchart LR
    WD["WarehouseFormDialog"] -->|"إنشاء / تعديل<br/>رمز فريد ومنع الحلقات"| WS[(WarehouseStore)]
    WDP["WarehouseDetailPage"] -->|"addShelf / addShelfRange من PREFIX-01 إلى n<br/>updateShelf / removeShelf / remove"| WS
    WS -->|"الحذف يعيد ربط الأبناء بالأب"| WS
    IL["ItemListPage"] -->|"قوائم الفئة والتصنيف"| CO[(CatalogOptionStore)]
    IW["ItemWizard (عدة خطوات)"] -->|"generateItemCode مثل RAW-MEC-0007<br/>كشف التكرار findByCode / textSimilarity"| INV[(InventoryStore.create)]
    INV -->|"الأرصدة الافتتاحية عبر receive بمصدر opening"| MV[(الحركات)]
    IC["ItemCardPage"] -->|"تعديل، طريقة التكلفة، هامش الربح،<br/>ملفات المواصفات، المواقع، المناقلة"| INV
```

#### 4.5.2 الوارد (`InboundPanel` ← `WarehouseUseCase.receive`)

```mermaid
sequenceDiagram
    actor SK as أمين المستودع
    participant IP as InboundPanel
    participant WU as WarehouseUseCase
    participant INV as InventoryStore
    participant PS as PurchaseStore
    SK->>IP: اختيار المادة والمستودع/الرف والكمية وتكلفة الوحدة والتاريخ<br/>والمصدر (supply أو invoice أو opening أو return أو other) ورقم المستند والمورد وتاريخ الصلاحية والملفات
    opt من طلب توريد
        IP->>WU: awaitingReceipt() أي ما اجتاز الجودة ولم يُستلم بعد
    end
    IP->>WU: receive(input)
    WU->>INV: receive فتُسجَّل حركة receipt بكمية موجبة
    INV->>INV: adjustLocations ثم stock = مجموع المواقع ثم تحديث unitCost من السجل (FIFO أو المتوسط)
    opt يوجد purchaseId والمرحلة مفتوحة
        WU->>PS: updateStage(warehouseReceipt, done)
    end
```

#### 4.5.3 طلبات الاحتياج والصادر (`OutboundPanel`، `RequisitionFormDialog`)

```mermaid
stateDiagram-v2
    state "مفتوح (new / preparing / ready)" as Open {
        new --> preparing
        preparing --> ready
        ready --> preparing
        preparing --> new
    }
    [*] --> new : RequisitionStore.create
    Open --> cancelled : قائمة الحالة
    Open --> delivered : نافذة الصرف ثم WarehouseUseCase.issueRequisition
    delivered --> [*]
    cancelled --> [*]
```

الترقيم: طلبات النظام تأخذ `MR-YYYY-NNN`. الطلبات الورقية تأخذ الرقم المُدخل، أو `MRP-YYYY-NNN`.
للطلب المفتوح يعرض `OutboundPanel` قائمة حالة تضم كل الحالات، فيمكن تعيين أي حالة مفتوحة مباشرة.
اختيار `delivered` لا يعيّنها مباشرة، بل يفتح نافذة الصرف. الطلبات المُسلَّمة والملغاة للقراءة فقط.
`RequisitionStore.setStatus` نفسها لا تتحقق من صحة الانتقالات.
`issueRequisition` تسجّل حركة `issue` لكل سطر كميته أكبر من صفر (مع `requisitionId` و`documentNo` و`sellPrice` الاختياري)،
ثم تعيّن الحالة `delivered` مع `deliveredAt = اليوم`.

حركات صادرة أخرى:
- **الصرف / الاستهلاك**: `InventoryStore.issue`. التكلفة تؤخذ من سجل التقييم وتُخزَّن على الحركة. وإن لم يُحدَّد موقع، تؤخذ الكمية من أكثر المواقع امتلاءً أولاً (`deductAnywhere`).
- **الإتلاف**: `issue({type: 'writeoff'})`.
- **المناقلة**: `InventoryStore.transfer` تكتب حركتين مرتبطتين (−المصدر / +الوجهة، بنفس `transferId`). ولا تغيّر التقييم.

#### 4.5.4 طلبات التوريد (`SupplyRequestsPage`)

```mermaid
flowchart LR
    A["مادة منخفضة أو حرجة<br/>suggestedSupply = التعبئة حتى الحد الأقصى (أو الأدنى)"] --> B["PurchaseStore.create<br/>materialId و warehouseId (الوجهة)<br/>والكمية والأولوية"]
    B --> C["تدفق المشتريات ذو المراحل العشر (§4.4)"]
    C --> D["اجتياز الجودة فيظهر في InboundPanel.awaitingReceipt"]
    D --> E["receive إلى المستودع الوجهة<br/>وإغلاق مرحلة warehouseReceipt"]
```

#### 4.5.5 تقارير المستودعات (`WarehouseReportsQuery`)

- `summaries`: لكل مستودع مع مستودعاته الفرعية: عدد المواد والكمية والقيمة، وعدد وكميات الوارد والصادر في آخر 30 يوماً.
- `stagnant(days)`: المواد الموجودة التي لم تُسجَّل لها حركة صادرة منذ N يوماً (العناصر الراكدة).
- `moving(days)`: أكثر المواد حركةً حسب عدد الحركات.
- `critical`: المواد الخارجة عن نطاق الحد الأدنى والأقصى (`empty`، `low`، `over`).
- `expiring(days)`: دفعات FIFO المتبقية التي ينتهي `expiryDate` لها خلال N يوماً.
- `alerts`: المخزون المنخفض أو النافد، وتجاوز الحد الأقصى، والمواد التي تنتهي صلاحيتها أو انتهت، وطلبات الاحتياج المفتوحة المتأخرة.

### 4.6 الإنتاج: المسار والتنفيذ ومراقبة الجودة

الفاعلون: مهندس التخطيط أو مدير الإنتاج (`routing.edit`)، والمشاهدون بصلاحية `production.view`.
الصفحات: `MakePoolPage`، و`RoutingEditorPage` مع `OperationForm`، و`GanttPage`.

```mermaid
flowchart TB
    MP["حوض التصنيع: مكونات MAKE مع حجم الدفعة والتكلفة"] --> RE["RoutingEditor(nodeId)"]
    RE --> NB["RoutingStore.createBlank<br/>التسلسل +10، تبدأ في اليوم التالي لآخر عملية<br/>8 ساعات مخططة، تجهيز 15 دقيقة، تشغيل 30 دقيقة لكل وحدة"]
    RE --> OF["OperationForm: الموقع internal (محطة عمل) أو<br/>company (قسم + أجر ساعة) أو<br/>external (مقاول + تكلفة وحدة)<br/>المدخلات (مادة / مكون / مخرج عملية)<br/>المستهلكات، التواريخ، نمط التقدم، الحقول المخصصة"]
    OF --> DONE["ProductionUseCase.setCompleted(true)"]
    DONE --> D1["completed و progress 100% و actualFinish<br/>onTime = actualFinish قبل أو يساوي latestFinish"]
    DONE --> D2{"هل consumablesPosted؟"}
    D2 -- لا --> D3["InventoryStore.move(المادة، consumption،<br/>الكمية × حجم الدفعة) لكل مستهلك<br/>ثم consumablesPosted = true"]
    OF --> QC["ProductionUseCase.rejectQuality(reworkSequence, note)"]
    QC --> Q1["العملية: qcStatus rejected و completed false"]
    QC --> Q2["كل عملية أخرى تسلسلها من reworkSequence فما فوق:<br/>completed false والتقدم 50% كحد أقصى"]
    RE --> G["جانت: من earliestStart إلى latestFinish لكل عملية<br/>مع تصفية حسب المشروع أو المكون"]
```

تكلفة العملية (`operationUnitCost`):
- internal: `(setupMin/60 × rate)/lot + runMin/60 × rate`، حيث rate هو أجر ساعة محطة العمل.
- company: `plannedHours × companyHourlyRate / lot`.
- external: `externalUnitCost`.
- ويُضاف في كل المواقع تكلفة المستهلكات `Σ qty × material.unitCost`.

### 4.7 تتبع المهام

الفاعلون: المدير (`tasks.manage`) في `/tasks/manage`، والموظف (`tasks.own`) في `/tasks/mine`.

#### 4.7.1 دورة حياة المهمة (`domain/rules/task-flow.ts`)

```mermaid
stateDiagram-v2
    [*] --> sent : TaskStore.create برقم TSK-NNN
    sent --> accepted : يقبلها الموظف
    sent --> rejected : يرفضها الموظف مع السبب والملاحظة
    rejected --> sent : يعيد المدير إسنادها لقسم أو موظف
    accepted --> active : يبدأ الموظف العمل
    active --> completed : ينهيها الموظف
    completed --> [*]
    note right of active
        logProgress بالكمية والجودة والملاحظة
        مسموح أثناء العمل
    end note
```

الأرشفة (`setArchived`) علامة مستقلة عن الحالة. كل انتقال يُضاف إلى `history[]`.
أسباب الرفض: `time` (عدم توافر الوقت)، `department` (خطأ في القسم)، `other` (سبب آخر).

#### 4.7.2 إنشاء المهام وتنفيذها

```mermaid
sequenceDiagram
    autonumber
    actor MG as المدير
    participant TM as TaskManagerPage
    participant TS as TaskStore
    actor EM as الموظف
    participant MT as MyTasksPage
    participant TW as TaskWorkflowUseCase
    participant RS as RoutingStore
    participant PU as ProductionUseCase

    MG->>TM: النطاق مشروع ثم المشروع ثم المكون ثم النشاط
    Note over TM: النشاط op:ID يعني مهمة operation (التواريخ والقسم من العملية، والهدف = حجم الدفعة)<br/>النشاط pr:STAGE يعني مهمة purchase (قسم المشتريات)<br/>النشاط custom أو النطاق المستقل يعني مهمة custom (العنوان إلزامي)
    TM->>TS: create بحالة sent و seenByAssignee false
    TS-->>EM: إشعار "مهمة جديدة" عبر NotificationsQuery
    EM->>MT: الفتح ثم markSeen
    alt الرفض
        MT->>TS: reject(السبب، الملاحظة) فيرى المدير "مهمة مُعادة"
        MG->>TS: reassign(القسم، الموظف) فتعود إلى sent
    else القبول والعمل
        MT->>TW: accept() إلى accepted
        MT->>TW: start() إلى active
        loop التقدم
            MT->>TW: logProgress(الكمية، الجودة سليمة، الملاحظة)
            TW->>RS: progressPercent للعملية = الأكبر بين الحالي ونسبة المهمة<br/>وإن كانت الجودة غير سليمة يصبح qcStatus للعملية rejected
        end
        MT->>TW: complete() إلى completed
        TW->>PU: setCompleted(operationId) لمهام العمليات فقط
    end
    MG-)EM: TaskChat عبر postMessage و markChatRead (عدّادات غير المقروء عبر chatReadAt)
```

### 4.8 التكلفة والتقدم التراكميان (نماذج قراءة)

يعيد `ProjectInsightsQuery` حساب هذه القيم تفاعلياً (computed signals) كلما تغيّرت الأسعار أو المسارات أو مكونات الشجرة أو طلبات الشراء.

```mermaid
flowchart BT
    subgraph LeafN["عقدة في المستوى N"]
        M1["المواد المرتبطة Σ الكمية × تكلفة الوحدة"]
        P1["شراء: purchaseUnitPrice"]
        O1["تصنيع: Σ operationUnitCost"]
    end
    LeafN --> U1["unitCost = ownMaterial + childrenCost + operationCost"]
    U1 --> E1["extendedCost = unitCost × quantity"]
    E1 --> Parent["childrenCost للأب = Σ extendedCost للأبناء"]
    Parent --> Root["تكلفة وحدة المستوى 0 (المشروع)"]
```

- **التكلفة** (`rollUpCost`): المكونات المُشتراة ليس لها تكلفة عمليات. وزمن التجهيز يُوزَّع على الدفعة.
- **التقدم** (`rollUpProgress`): المكون المُشترى يأخذ تقدم طلب شرائه (المراحل المكتملة ÷ 10). والمكون المُصنَّع يأخذ متوسط تقدم أبنائه مع تقدم عملياته الخاصة مرجحاً بالساعات المخططة. نمط النسبة يستخدم النسبة المخزنة، ونمط الكمية يستخدم الكمية المنجزة ÷ حجم الدفعة.
- **المحاكاة** (`CostingPage`، `costing.simulate`): تعدّل `Material.unitCost` و`BomNode.purchaseUnitPrice` مباشرة، فتتحدث التكلفة التراكمية فوراً.

### 4.9 لوحة القيادة والإشعارات

```mermaid
flowchart LR
    subgraph Sources["المصادر"]
        PJ[ProjectStore]
        BS[BomStore]
        PS[PurchaseStore]
        RS[RoutingStore]
        TS[TaskStore]
        INV[InventoryStore]
    end
    Sources --> DQ["DashboardQuery<br/>المؤشرات · بطاقات المشاريع (التقدم، تكلفة الوحدة، الأيام المتبقية)<br/>قمع الشراء حسب المرحلة الحالية · نسبة التصنيع والشراء<br/>العمليات القادمة (7 أيام)"]
    Sources --> NQ["NotificationsQuery (مفلترة حسب الصلاحية)"]
    NQ --> N1["tasks.own: المهام الجديدة غير المطّلع عليها"]
    NQ --> N2["الجميع: رسائل المحادثة غير المقروءة (للمكلَّف أو المنشئ)"]
    NQ --> N3["tasks.manage: المهام المُعادة"]
    NQ --> N4["procurement.view: رفض الجودة · تأخر ETA"]
    NQ --> N5["production.view: العمليات المتأخرة"]
    NQ --> N6["inventory.view: مخزون تحت الحد الأدنى"]
    DQ --> DP[DashboardPage]
    NQ --> SH["جرس الإشعارات في Shell"]
```

### 4.10 إدارة النظام

```mermaid
flowchart TB
    subgraph Roles["/admin/roles (admin.roles)"]
        R1["إنشاء دور (الاسم، الوصف، اللون، الصلاحيات)"]
        R2["togglePermission / setPermissions (ليس على r-admin)"]
        R3["remove (للأدوار غير المدمجة فقط)، ويعرض الموظفين withRole"]
    end
    subgraph Users["/admin/users (admin.users)"]
        U1["إنشاء / تعديل Employee: الاسم، المسمى، القسم، الدور، البريد، فعّال"]
        U2["المستخدمون غير الفعّالين مستبعدون من الإسناد ومن بديل الدخول"]
    end
    subgraph Fields["/admin/fields (admin.fields)"]
        F1["CustomFieldStore.create لكل كيان<br/>bomNode · supplier · purchase · material · operation"]
        F2["النوع، الإلزام، الخيارات، الوحدة، النص التوضيحي، showInList، active"]
        F3["تحريك لأعلى/لأسفل (الترتيب) · حذف · معاينة مباشرة"]
    end
    Fields --> Forms["CustomFieldsForm في صفحات الكيانات<br/>ثم store.setCustomField(id, fieldId, value)"]
    Users --> Shell["مبدّل المستخدم في Shell (دخول محاكى)"]
    Roles --> Auth["AuthorizationService"]
```

---

## 5. مصفوفة تفاعل المكونات

مكونات الوحدات ← خدمات التطبيق التي تحقنها (من `inject(...)` في كل ملف `.ts`).

| مكون الوحدة | المخازن | حالات الاستخدام / الاستعلامات |
|---|---|---|
| `Shell` | Session، Employee، Role | AuthorizationService، NotificationsQuery |
| `DashboardPage` | Session | DashboardQuery |
| `ProjectListPage` | Project، Bom، Program، ProjectModel | ProjectSetupUseCase، ProjectInsightsQuery، Auth |
| `HierarchyChart` / `ProjectModelsPanel` | Program، ProjectModel، Project | Auth |
| `BomExplorerPage`، `BomDiagram(Node)` | Bom، Project، Employee | ProjectInsightsQuery |
| `AddComponentDialog` | Bom، Employee | — |
| `ItemDetailPage` | Bom، Project، Inventory، Purchase، Routing، Warehouse، Employee، CustomField | SourcingUseCase، ProjectSetupUseCase، ProjectInsightsQuery، Auth |
| `NodeActions` / `NodeTasksDialog` | Bom، Purchase، Task | TaskViewQuery، Auth |
| `CostingPage` | Bom، Inventory، Project | ProjectInsightsQuery، Auth |
| `PurchaseListPage` | Purchase، Bom، Project، Supplier | — |
| `PurchaseDetailPage` | Purchase، Bom، Project، Supplier، CustomField | PurchaseWorkflowUseCase، Auth |
| `ContactsPanel` / `QuotesPanel` | Purchase، Supplier | — |
| `McdmPanel` / `OptionsReport` | Purchase، Supplier | PurchaseWorkflowUseCase |
| `SuppliersPage` | Supplier، Purchase، Bom، Project، CustomField | — |
| `MakePoolPage` | Bom، Project، Routing | ProjectInsightsQuery |
| `RoutingEditorPage` | Bom، Project، Routing، Workstation، Department، Inventory | ProductionUseCase، ProjectInsightsQuery، Auth |
| `OperationForm` | Bom، Routing، Workstation، Department، Inventory، CustomField | ProductionUseCase، ProjectInsightsQuery |
| `GanttPage` | Bom، Project، Routing، Workstation | — |
| `TaskManagerPage` | Task، Bom، Project، Purchase، Routing، Workstation، Department، Employee، Session | TaskViewQuery، ProjectInsightsQuery |
| `MyTasksPage` | Task، Employee، Session | TaskWorkflowUseCase، TaskViewQuery |
| `TaskChat` | Task، Employee، Session | — |
| `WarehouseDashboardPage` | Warehouse، Inventory، Requisition، Employee | WarehouseReportsQuery، WarehouseUseCase |
| `WarehouseDetailPage` | Warehouse، Inventory، CatalogOption، Employee | WarehouseReportsQuery |
| `ItemListPage` / `ItemWizard` | Inventory، CatalogOption، Warehouse، CustomField | — |
| `ItemCardPage` | Inventory، Warehouse، CatalogOption | Auth |
| `SupplyRequestsPage` | Purchase، Inventory، Supplier، Warehouse | — |
| `MovementsPage` | Inventory، Requisition | WarehouseUseCase |
| `InboundPanel` | Inventory، Purchase، Supplier، Warehouse | WarehouseUseCase |
| `OutboundPanel` / `RequisitionFormDialog` | Inventory، Requisition، Department، Project، Warehouse | WarehouseUseCase |
| `RolesPage` | Role، Employee | — |
| `UsersPage` | Employee، Role، Department، Session | — |
| `CustomFieldsPage` | CustomField | — |

### 5.1 اعتماديات حالات الاستخدام على المخازن

```mermaid
flowchart LR
    PSU[ProjectSetupUseCase] --> ProjectStore & BomStore & RoutingStore & TaskStore & PurchaseStore & ProjectModelStore
    SU[SourcingUseCase] --> BomStore & PurchaseStore & PIQ[ProjectInsightsQuery]
    PWU[PurchaseWorkflowUseCase] --> PurchaseStore & InventoryStore & BomStore
    PU[ProductionUseCase] --> RoutingStore & InventoryStore & PIQ
    TWU[TaskWorkflowUseCase] --> TaskStore & RoutingStore & PU
    WU[WarehouseUseCase] --> InventoryStore & PurchaseStore & RequisitionStore
    PIQ --> ProjectStore & BomStore & RoutingStore & InventoryStore & WorkstationStore & PurchaseStore
```

---

## 6. اللبنات المشتركة

| الوحدة | الغرض |
|---|---|
| `core/feedback` (`ToastService`، `ConfirmService`، `FeedbackHost`) | رسائل التنبيه للمستخدم ونوافذ التأكيد للإجراءات الحساسة |
| `shared/ui/custom-fields-form` | يعرض تعريفات `CustomFieldDefinition` الفعّالة لكيان ما ويُطلق تغييرات القيم |
| `shared/ui/file-drop`، `attachment-list` | التقاط بيانات المرفقات، مع التحقق من الامتدادات وفق `ATTACHMENT_RULES` (محتوى الملف نفسه لا يُخزَّن) |
| `shared/ui/form-draft` (`appDraft`) | يحفظ النموذج في `localStorage` تلقائياً أثناء الكتابة، ويستعيده عند إعادة فتح النموذج، ويحذفه عند الإرسال |
| `shared/ui/*` (modal، page-header، stat-card، progress، skeleton، empty-state، avatar، icon، logo، product-visual، image-picker) | مكونات عرض |
| `shared/pipes/format.pipes` | أنابيب تنسيق |
| `features/warehouse/shared/csv.ts` | تصدير CSV بترميز UTF-8 يفتح بشكل صحيح في Excel (مع العربية) |
