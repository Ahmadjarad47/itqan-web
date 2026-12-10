import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { EntityId } from '@domain/models';
import { BranchReportGateway, ReportFile } from '@domain/ports/branch-report.gateway';
import { firstValueFrom } from 'rxjs';
import { API_BASE } from '../api-error';

/** REST adapter of the branch report: `GET nodes/{id}/report` answers with the .xlsx bytes. */
@Injectable({ providedIn: 'root' })
export class HttpBranchReportGateway extends BranchReportGateway {
  private readonly http = inject(HttpClient);

  async download(nodeId: EntityId): Promise<ReportFile> {
    const response = await firstValueFrom(
      this.http.get(`${API_BASE}/nodes/${nodeId}/report`, { responseType: 'blob', observe: 'response' }),
    );
    return {
      blob: response.body ?? new Blob(),
      fileName: fileNameFrom(response.headers.get('Content-Disposition')) ?? `branch-report-${nodeId}.xlsx`,
    };
  }
}

/** Reads `filename*=UTF-8''…` first (keeps Arabic), then plain `filename=`. */
export function fileNameFrom(disposition: string | null): string | null {
  if (!disposition) {
    return null;
  }
  const encoded = /filename\*\s*=\s*(?:UTF-8|utf-8)''([^;]+)/.exec(disposition);
  if (encoded) {
    try {
      return decodeURIComponent(encoded[1].trim());
    } catch {
      // fall through to the plain name
    }
  }
  const plain = /filename\s*=\s*"?([^";]+)"?/.exec(disposition);
  return plain ? plain[1].trim() : null;
}
