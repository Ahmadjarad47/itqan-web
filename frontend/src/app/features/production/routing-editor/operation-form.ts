import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { ProjectInsightsQuery } from '@application/queries/project-insights.query';
import { BomStore } from '@application/state/bom.store';
import { CustomFieldStore } from '@application/state/custom-field.store';
import { InventoryStore } from '@application/state/inventory.store';
import { RoutingStore, WorkstationStore } from '@application/state/routing.store';
import { ProductionUseCase } from '@application/use-cases/production.use-case';
import { ToastService } from '@core/feedback/toast.service';
import { AuthorizationService } from '@application/auth/authorization.service';
import {
  COST_MODE_LABELS,
  EntityId,
  INPUT_KIND_LABELS,
  OperationCostMode,
  OperationInputKind,
  OPERATION_LOCATION_KEYS,
  OPERATION_LOCATIONS,
  OperationLocation,
  ProgressMode,
  RoutingOperation,
  SELECTABLE_LOCATIONS,
  UNIT_LABELS,
} from '@domain/models';
import { diffDays } from '@domain/rules';
import { DepartmentStore } from '@application/state/organization.store';
import { NumberRules, parseNumber } from '@shared/forms/parse-number';
import { MoneyPipe, NumPipe, ArCountPipe } from '@shared/pipes/format.pipes';
import { CustomFieldChange, CustomFieldsForm } from '@shared/ui/custom-fields/custom-fields-form';
import { Icon } from '@shared/ui/icon/icon';
import { StationPicker } from './station-picker';

type OpChanges = Partial<Omit<RoutingOperation, 'id' | 'nodeId'>>;

/** Full editor of a routing operation; every change is saved immediately. */
@Component({
  selector: 'app-operation-form',
  imports: [ArCountPipe, Icon, CustomFieldsForm, MoneyPipe, NumPipe, StationPicker],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './operation-form.html',
  styleUrl: './operation-form.scss',
})
export class OperationForm {
  private readonly routing = inject(RoutingStore);
  private readonly production = inject(ProductionUseCase);
  private readonly bom = inject(BomStore);
  private readonly insights = inject(ProjectInsightsQuery);
  private readonly toast = inject(ToastService);
  /** The cost strip is for costing.view (the server sends production no figures). */
  protected readonly seesCost = computed(() => this.auth.can('costing.view'));
  private readonly auth = inject(AuthorizationService);
  protected readonly inventory = inject(InventoryStore);
  protected readonly workstations = inject(WorkstationStore);
  protected readonly departments = inject(DepartmentStore);

  private readonly fieldDefinitions = inject(CustomFieldStore);

  readonly operation = input.required<RoutingOperation>();
  readonly readonly = input(false);

  protected readonly customFields = computed(() => this.fieldDefinitions.activeFor('operation'));

  protected readonly unitLabels = UNIT_LABELS;
  protected readonly locations = OPERATION_LOCATIONS;
  /** Inside the company or a subcontractor; an older «قسم آخر» operation keeps its own button so it still shows what it is. */
  protected readonly locationKeys = computed(() =>
    this.operation().location === 'company' ? OPERATION_LOCATION_KEYS : SELECTABLE_LOCATIONS,
  );
  protected readonly externalDays = computed(() => diffDays(this.operation().earliestStart, this.operation().latestFinish) + 1);
  protected readonly costModes = Object.keys(COST_MODE_LABELS) as OperationCostMode[];
  protected readonly costModeLabels = COST_MODE_LABELS;
  protected readonly inputKinds = Object.keys(INPUT_KIND_LABELS) as OperationInputKind[];
  protected readonly inputKindLabels = INPUT_KIND_LABELS;
  protected readonly newInputKind = signal<OperationInputKind>('component');
  protected readonly newInputRef = signal('');
  protected readonly newInputQty = signal(1);
  protected readonly newConsumable = signal('');
  protected readonly newConsumableQty = signal(1);
  protected readonly reworkTo = signal<number | null>(null);

  protected readonly lot = computed(() => this.insights.lotSize(this.operation().nodeId));
  protected readonly cost = computed(() => this.insights.operations().get(this.operation().id));
  protected readonly siblings = computed(() => this.routing.forNode(this.operation().nodeId));

  /** Candidate inputs per kind: sub-components (any level below), other operation outputs. */
  protected readonly inputOptions = computed(() => {
    const nodeId = this.operation().nodeId;
    const tree = this.bom.tree();
    const descendants = tree.descendants(nodeId);
    const ops = [...this.siblings().filter((op) => op.sequence < this.operation().sequence)];
    for (const child of tree.children(nodeId)) ops.push(...this.routing.forNode(child.id));
    return {
      component: descendants.map((n) => ({ id: n.id, label: `${n.code} — ${n.name}` })),
      operation: ops.map((op) => ({
        id: op.id,
        label: `${this.bom.find(op.nodeId)?.code} / ${op.sequence} — ${op.name}`,
      })),
    } satisfies Record<OperationInputKind, { id: string; label: string }[]>;
  });

  protected setCustomField(change: CustomFieldChange): void {
    this.routing.setCustomField(this.operation().id, change.fieldId, change.value);
  }

  protected update(changes: OpChanges): void {
    this.routing.update(this.operation().id, changes);
  }

  /** Invalid input keeps the stored value; the field always shows what was saved. */
  protected setNumber(field: 'sequence' | 'plannedHours' | 'actualHours' | 'setupMinutes' | 'runMinutesPerUnit' | 'externalUnitCost' | 'companyHourlyRate' | 'completedQuantity' | 'lumpUnitCost' | 'machineHourlyRate' | 'workerHourlyRate', input: HTMLInputElement): void {
    const rules: NumberRules = field === 'sequence' ? { min: 1, integer: true } : field === 'completedQuantity' ? { max: this.lot() } : {};
    const value = parseNumber(input.value, rules);
    if (value !== null) this.update({ [field]: value });
    input.value = String(this.routing.find(this.operation().id)?.[field] ?? '');
  }

  protected setLocation(location: OperationLocation): void {
    this.update({ location });
  }

  /** Spec 12, L7: by the hour, or one amount per unit. */
  protected setCostMode(costMode: OperationCostMode): void {
    this.update({ costMode });
  }

  /** Spec 12, L9: part 04 company work priced by hours keeps that price until a cost per unit is entered. */
  protected readonly legacyCompanyCost = computed(() => {
    const op = this.operation();
    return op.location === 'company' && op.externalUnitCost === 0 && op.companyHourlyRate > 0 ? op.companyHourlyRate : null;
  });

  protected setWorkstation(id: EntityId | null): void {
    this.update({ workstationId: id || null });
  }

  protected setProgressMode(mode: ProgressMode): void {
    this.update({ progressMode: mode });
  }

  protected setProgress(value: number): void {
    this.update({ progressPercent: Math.min(100, Math.max(0, value || 0)) });
  }

  protected setCompleted(done: boolean): void {
    this.production.setCompleted(this.operation().id, done);
  }

  protected setOnTime(onTime: boolean): void {
    this.update(onTime ? { onTime, delayReason: '' } : { onTime });
  }

  protected inputLabel(kind: OperationInputKind, refId: EntityId): string {
    return this.inputOptions()[kind]?.find((o) => o.id === refId)?.label ?? refId; // a raw-material input (part 05b) is not offered here, so it shows its id
  }

  protected addInput(): void {
    if (!this.newInputRef()) return;
    this.update({
      inputs: [...this.operation().inputs, { kind: this.newInputKind(), refId: this.newInputRef(), quantity: this.newInputQty() || 1 }],
    });
    this.newInputRef.set('');
    this.newInputQty.set(1);
  }

  protected removeInput(index: number): void {
    this.update({ inputs: this.operation().inputs.filter((_, i) => i !== index) });
  }

  protected addConsumable(): void {
    if (!this.newConsumable()) return;
    this.update({
      consumables: [...this.operation().consumables, { materialId: this.newConsumable(), quantity: this.newConsumableQty() || 1 }],
    });
    this.newConsumable.set('');
    this.newConsumableQty.set(1);
  }

  protected removeConsumable(materialId: EntityId): void {
    this.update({ consumables: this.operation().consumables.filter((c) => c.materialId !== materialId) });
  }

  protected passQc(): void {
    this.update({ qcStatus: 'passed', reworkSequence: null });
    this.toast.success('اجتازت العملية فحص الجودة');
  }

  protected rejectQc(): void {
    if (!this.operation().qcNote.trim()) {
      this.toast.warning('اكتب ملاحظة الفحص', 'سبب الرفض مطلوب قبل إرجاع العملية');
      return;
    }
    const target = this.reworkTo() ?? this.operation().sequence;
    this.production.rejectQuality(this.operation().id, target, this.operation().qcNote);
    this.toast.warning('رُفضت العملية في فحص الجودة', `العودة إلى العملية ${target}`);
  }
}
