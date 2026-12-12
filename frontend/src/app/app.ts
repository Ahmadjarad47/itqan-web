import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { ContextMenu } from '@core/context-menu/context-menu';
import { MaintenanceOverlay } from '@core/maintenance/maintenance-overlay';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, ContextMenu, MaintenanceOverlay],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<router-outlet /><app-context-menu /><app-maintenance-overlay />',
})
export class App {}
