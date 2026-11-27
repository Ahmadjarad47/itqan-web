import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { CompanyProfile } from '@domain/models';
import { CompanyRepository } from '@domain/ports/repositories';
import { firstValueFrom } from 'rxjs';
import { API_BASE } from '../api-error';
import { ifMatch } from '../http-repository';

interface CompanyDto {
  code: string;
  name: string;
  version: number;
}

@Injectable({ providedIn: 'root' })
export class HttpCompanyRepository extends CompanyRepository {
  private readonly http = inject(HttpClient);

  async get(): Promise<CompanyProfile & { version: number }> {
    return this.map(await firstValueFrom(this.http.get<CompanyDto>(`${API_BASE}/company`)));
  }

  async save(profile: CompanyProfile, version: number): Promise<CompanyProfile & { version: number }> {
    return this.map(await firstValueFrom(this.http.put<CompanyDto>(`${API_BASE}/company`, profile, { headers: ifMatch(version) })));
  }

  private map(dto: CompanyDto): CompanyProfile & { version: number } {
    return { code: dto.code, name: dto.name, version: dto.version };
  }
}
