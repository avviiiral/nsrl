import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { HeroComponent } from '../shared/hero';

@Component({
  selector: 'app-not-found-page',
  imports: [RouterLink, HeroComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-hero
      eyebrow="Page not found"
      title="This road does not go anywhere."
      lead="The page you asked for is not on this site. It may have moved in the redesign."
      [shot]="1"
    >
      <a class="btn btn--red" routerLink="/">Go to the homepage</a>
      <a class="btn btn--ghost" routerLink="/contact">Contact NSRL</a>
    </app-hero>
  `,
})
export class NotFoundPage {}
