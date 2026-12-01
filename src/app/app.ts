import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ActivatedRoute, NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { AnalyticsService } from './core/analytics.service';
import { PageSeo, SeoService } from './core/seo.service';
import { LINKS } from './core/links';
import { SITE } from './core/site.config';
import { FooterComponent } from './shared/footer';
import { HeaderComponent } from './shared/header';
import { ScrollToTopComponent } from './shared/scroll-to-top';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, HeaderComponent, FooterComponent, ScrollToTopComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <a class="skip" href="#main" (click)="skip($event, main)">Skip to content</a>
    <app-header />
    <main id="main" #main tabindex="-1"><router-outlet /></main>
    <app-footer />
    <app-scroll-to-top />

    <!-- Phones keep call, WhatsApp and enquiry one thumb away on every page. -->
    <div class="quick">
      <a class="quick__call" [href]="links.tel(phone.tel)" [attr.aria-label]="'Call NSRL on ' + phone.display">Call</a>
      <a class="quick__wa" [href]="links.whatsapp(phone.whatsapp)" target="_blank" rel="noopener" [attr.aria-label]="'WhatsApp NSRL on ' + phone.display">WhatsApp</a>
      <a class="quick__enquiry" routerLink="/enquiry">Enquiry</a>
    </div>
  `,
  styles: `
    main {
      display: block;
      outline: none;
    }
    .skip {
      position: absolute;
      left: 0.5rem;
      top: -4rem;
      z-index: 100;
      padding: 0.75rem 1rem;
      background: var(--red);
      color: var(--paper);
      font-weight: 650;
    }
    .skip:focus {
      top: 0.5rem;
    }
    .quick {
      position: fixed;
      inset: auto 0 0 0;
      z-index: 45;
      display: grid;
      grid-template-columns: 1fr 1.2fr 1.3fr;
      box-shadow: 0 -1px 0 rgb(15 18 20 / 0.15);
    }
    .quick a {
      display: grid;
      place-items: center;
      min-height: 3.5rem;
      padding: 0.25rem 0.5rem;
      font-weight: 700;
      text-align: center;
      line-height: 1.15;
      text-decoration: none;
    }
    .quick__call {
      background: var(--paper);
      color: var(--ink);
    }
    .quick__wa {
      background: #17703c;
      color: #fff;
    }
    .quick__enquiry {
      background: var(--red);
      color: var(--paper);
    }
    @media (min-width: 48rem) {
      .quick {
        display: none;
      }
    }
  `,
})
export class App {
  protected readonly phone = SITE.phones[0];
  protected readonly links = LINKS;

  constructor() {
    const router = inject(Router);
    const route = inject(ActivatedRoute);
    const seo = inject(SeoService);
    const analytics = inject(AnalyticsService);
    analytics.init();

    router.events.pipe(filter((e) => e instanceof NavigationEnd)).subscribe((e) => {
      let leaf = route;
      while (leaf.firstChild) leaf = leaf.firstChild;
      const page = leaf.snapshot.data['seo'] as PageSeo | undefined;
      if (!page) return;
      seo.apply(page, e.urlAfterRedirects);
      analytics.pageView(e.urlAfterRedirects, page.title);
    });
  }

  protected skip(event: Event, main: HTMLElement): void {
    event.preventDefault();
    main.focus();
    main.scrollIntoView();
  }
}
