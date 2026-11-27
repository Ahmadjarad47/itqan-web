import { Injectable } from '@angular/core';
import { CustomFieldValue, Supplier } from '@domain/models';
import { SupplierRepository } from '@domain/ports/repositories';
import { HttpRepository } from '../http-repository';

interface SupplierDto {
  id: string;
  name: string;
  category: string;
  rating: number;
  contactPerson: string;
  phone: string;
  email: string;
  city: string;
  customFields?: Record<string, CustomFieldValue> | null;
  version?: number;
}

@Injectable({ providedIn: 'root' })
export class HttpSupplierRepository extends HttpRepository<Supplier, SupplierDto> implements SupplierRepository {
  protected readonly path = '/suppliers';

  protected fromDto(dto: SupplierDto): Supplier {
    return {
      id: dto.id,
      name: dto.name,
      category: dto.category,
      rating: dto.rating,
      contactPerson: dto.contactPerson ?? '',
      phone: dto.phone ?? '',
      email: dto.email ?? '',
      city: dto.city ?? '',
      customFields: dto.customFields ?? {},
      version: dto.version,
    };
  }

  protected toCreate(draft: Omit<Supplier, 'id' | 'version'>): unknown {
    return { name: draft.name, category: draft.category, rating: draft.rating, contactPerson: draft.contactPerson, phone: draft.phone, email: draft.email, city: draft.city };
  }

  protected toUpdate(s: Supplier): unknown {
    return this.toCreate(s);
  }
}
