import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Unit, ReceiptSource, StockMovement, StockMovementType } from '@domain/models';
import { MovementFilter, MovementGroup, MovementGrouping, MovementPage, MovementRow, MovementTotals } from '@domain/ports/stock-movements';
import { AdjustmentInput, IssueInput, ReceiptInput, StockMovementRepository, StockPosted, TransferInput } from '@domain/ports/repositories';
import { firstValueFrom } from 'rxjs';
import { API_BASE } from '../api-error';
import { PagedDto } from '../http-repository';

interface NamesDto {
  materialCode: string;
  materialName: string;
  unit: Unit;
  warehouseName: string;
  shelfCode: string | null;
}

interface MovementDto {
  id: string;
  materialId: string;
  type: StockMovementType;
  quantity: number;
  date: string;
  at: string;
  warehouseId: string | null;
  shelfId: string | null;
  unitCost: number | null;
  sellPrice: number | null;
  source: ReceiptSource | null;
  documentNo: string;
  reference: string;
  expiryDate: string | null;
  transferId: string | null;
  requisitionId: string | null;
  supplierId: string | null;
  purchaseId: string | null;
}

interface PostedDto {
  materialId: string;
  stock: number;
  unitCost: number;
  movements: MovementDto[];
}

@Injectable({ providedIn: 'root' })
export class HttpStockMovementRepository extends StockMovementRepository {
  private readonly http = inject(HttpClient);

  async list(filter: MovementFilter, page: number, pageSize: number): Promise<MovementPage<MovementRow>> {
    const result = await this.read<PagedDto<MovementDto & NamesDto>>('', filter, { page: String(page), pageSize: String(pageSize) });
    return {
      page: result.page,
      pageSize: result.pageSize,
      total: result.total,
      items: result.items.map((dto) => ({
        movement: this.map(dto),
        materialCode: dto.materialCode,
        materialName: dto.materialName,
        unit: dto.unit,
        warehouseName: dto.warehouseName,
        shelfCode: dto.shelfCode,
      })),
    };
  }

  async groups(filter: MovementFilter, by: MovementGrouping, page: number, pageSize: number): Promise<MovementPage<MovementGroup>> {
    const result = await this.read<PagedDto<MovementGroup>>('/groups', filter, { by, page: String(page), pageSize: String(pageSize) });
    return { items: result.items, page: result.page, pageSize: result.pageSize, total: result.total };
  }

  totals(filter: MovementFilter): Promise<MovementTotals> {
    return this.read<MovementTotals>('/totals', filter, {});
  }

  private read<T>(path: string, filter: MovementFilter, extra: Record<string, string>): Promise<T> {
    const params = new URLSearchParams(extra);
    for (const [key, value] of Object.entries(filter)) {
      const text = String(value ?? '').trim();
      if (text) params.set(key, text);
    }
    const query = params.toString();
    return firstValueFrom(this.http.get<T>(`${API_BASE}/stock/movements${path}${query ? '?' + query : ''}`));
  }

  async receive(input: ReceiptInput): Promise<StockPosted> {
    return this.posted(
      await firstValueFrom(
        this.http.post<PostedDto>(`${API_BASE}/stock/receipts`, {
          materialId: input.materialId,
          warehouseId: input.warehouseId,
          shelfId: input.shelfId,
          quantity: input.quantity,
          unitCost: input.unitCost,
          date: input.date,
          source: input.source,
          documentNo: input.documentNo,
          reference: input.reference ?? '',
          expiryDate: input.expiryDate ?? null,
        }),
      ),
    );
  }

  async issue(input: IssueInput): Promise<StockPosted> {
    return this.posted(
      await firstValueFrom(
        this.http.post<PostedDto>(`${API_BASE}/stock/issues`, {
          materialId: input.materialId,
          type: input.type,
          warehouseId: input.warehouseId,
          shelfId: input.shelfId,
          quantity: input.quantity,
          date: input.date,
          reference: input.reference,
          documentNo: input.documentNo ?? '',
          sellPrice: input.sellPrice ?? null,
        }),
      ),
    );
  }

  async transfer(input: TransferInput): Promise<StockPosted> {
    return this.posted(
      await firstValueFrom(
        this.http.post<PostedDto>(`${API_BASE}/stock/transfers`, {
          materialId: input.materialId,
          from: input.from,
          to: input.to,
          quantity: input.quantity,
          date: input.date,
          reference: input.reference,
        }),
      ),
    );
  }

  async adjust(input: AdjustmentInput): Promise<StockPosted> {
    return this.posted(
      await firstValueFrom(
        this.http.post<PostedDto>(`${API_BASE}/stock/adjustments`, {
          materialId: input.materialId,
          warehouseId: input.warehouseId,
          shelfId: input.shelfId,
          countedQuantity: input.countedQuantity,
          date: input.date,
          reference: input.reference,
        }),
      ),
    );
  }

  private posted(dto: PostedDto): StockPosted {
    return { materialId: dto.materialId, stock: dto.stock, unitCost: dto.unitCost, movements: dto.movements.map((m) => this.map(m)) };
  }

  private map(dto: MovementDto): StockMovement {
    return {
      id: dto.id,
      materialId: dto.materialId,
      type: dto.type,
      quantity: dto.quantity,
      reference: dto.reference ?? '',
      at: dto.at,
      date: dto.date,
      warehouseId: dto.warehouseId,
      shelfId: dto.shelfId,
      unitCost: dto.unitCost,
      sellPrice: dto.sellPrice,
      source: dto.source,
      documentNo: dto.documentNo ?? '',
      supplierId: dto.supplierId,
      purchaseId: dto.purchaseId,
      requisitionId: dto.requisitionId,
      expiryDate: dto.expiryDate,
      transferId: dto.transferId,
      attachments: [],
    };
  }
}
