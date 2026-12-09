import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { ContextMenu } from '@core/context-menu/context-menu';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, ContextMenu],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<router-outlet /><app-context-menu />',
})
export class App {}
