import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { DataCoverage } from '@core/data/data-coverage';
import { ReceiptSource, StockMovement, StockMovementType } from '@domain/models';
import { AdjustmentInput, IssueInput, ReceiptInput, StockMovementRepository, StockPosted, TransferInput } from '@domain/ports/repositories';
import { firstValueFrom } from 'rxjs';
import { API_BASE } from '../api-error';
import { PagedDto } from '../http-repository';
import { MAX_PAGES, readPages } from '../load-limits';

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
  private readonly coverage = inject(DataCoverage);

  async getAll(): Promise<StockMovement[]> {
    const items = await readPages(this.coverage, 'movements', MAX_PAGES, (page) =>
      firstValueFrom(this.http.get<PagedDto<MovementDto>>(`${API_BASE}/stock/movements?page=${page}&pageSize=200`)),
    );
    return items.map((dto) => this.map(dto));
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
