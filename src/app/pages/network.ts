import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LINKS } from '../core/links';
import { CITIES } from '../core/site.config';
import { CtaSectionComponent } from '../shared/cta-section';
import { HeroComponent } from '../shared/hero';
import { NetworkSectionComponent } from '../shared/network-section';
import { RevealDirective } from '../shared/reveal.directive';
import { SectionHeadingComponent } from '../shared/section-heading';

@Component({
  selector: 'app-network-page',
  imports: [RouterLink, HeroComponent, NetworkSectionComponent, SectionHeadingComponent, CtaSectionComponent, RevealDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-hero
      eyebrow="Our network"
      title="Indore at the centre, branches in seven cities."
      lead="Where NSRL has its own offices, and the cities it serves."
      [shot]="1"
    />

    <section id="map" class="section section--asphalt on-dark">
      <div class="wrap stack" style="--stack: 2.5rem">
        <app-section-heading
          title="Explore the network"
          lead="Red marks an NSRL office. A white ring marks a city served. Choose any location for details."
        />
        @defer (hydrate on viewport) {
          <app-network-section />
        }
      </div>
    </section>

    <section class="section">
      <div class="wrap grid">
        <div class="col-6" appReveal>
          <h2 class="h3">Offices</h2>
          <p class="muted lists__note">Head office and branches staffed by NSRL.</p>
          <ul class="names">
            @for (c of offices; track c.id) {
              <li>
                <a class="names__link" routerLink="/network" [queryParams]="{ city: c.id }" fragment="map">{{ c.name }}</a>
                @if (c.headOffice) {
                  <a class="tag" [href]="links.map" target="_blank" rel="noopener">Head office · map</a>
                }
              </li>
            }
          </ul>
        </div>
        <div class="col-6" appReveal [style.--reveal-delay]="'120ms'">
          <h2 class="h3">Cities served</h2>
          <p class="muted lists__note">Commercial centres NSRL moves goods to and from.</p>
          <ul class="names">
            @for (c of served; track c.id) {
              <li>
                <a class="names__link" routerLink="/network" [queryParams]="{ city: c.id }" fragment="map">{{ c.name }}</a>
              </li>
            }
          </ul>
        </div>
      </div>
    </section>

    @defer (hydrate on viewport) {

      <app-cta-section title="Shipping to or from one of these cities?" />

    }
  `,
  styles: `
    .lists__note {
      margin: 0.4rem 0 1.25rem;
    }
    .names li {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 1rem;
      padding-block: 0.7rem;
      border-top: 1px solid var(--ink);
      font-stretch: 78%;
      font-weight: 750;
      font-size: var(--step-2);
      line-height: 1.1;
    }
    .names li:first-child {
      border-top-width: 2px;
    }
    .names__link {
      flex: 1;
      padding-block: 0.2rem;
      text-decoration: none;
      background: linear-gradient(var(--signal), var(--signal)) left bottom / 0 3px no-repeat;
      transition: background-size 0.3s var(--ease);
    }
    .names__link:hover,
    .names__link:focus-visible {
      background-size: 100% 3px;
    }
    .names__link::after {
      content: ' →';
      opacity: 0.35;
    }
    .tag {
      text-decoration: none;
      padding: 0.25rem 0.6rem;
      background: var(--red);
      color: var(--paper);
      border: 0;
      border-radius: 3px;
      font-stretch: 100%;
      font-size: var(--step--1);
      font-weight: 650;
      white-space: nowrap;
    }
  `,
})
export class NetworkPage {
  protected readonly links = LINKS;
  protected readonly offices = CITIES.filter((c) => c.branch);
  protected readonly served = CITIES.filter((c) => c.served);
}
