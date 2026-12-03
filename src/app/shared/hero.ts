import {
  ChangeDetectionStrategy,
  Component,
  DOCUMENT,
  DestroyRef,
  ElementRef,
  PLATFORM_ID,
  afterNextRender,
  computed,
  inject,
  input,
  viewChild,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { IMAGES, ImageKey } from '../core/site.config';
import { HighwayStageComponent } from './highway-stage';
import { ParallaxDirective } from './parallax.directive';

/** How far the camera travels along its route while the opening scrolls away. */
const DRIFT = 0.14;

/**
 * Opening for inner pages. Dark, like the homepage, so the header reads the
 * same everywhere. Behind the title, the same NSRL truck as the homepage runs
 * down the highway at dusk; `shot` picks where along the homepage's camera
 * route each page looks at it from, and the camera drifts on a little as the
 * reader scrolls. Where the page has a company photograph, the photograph is
 * shown instead.
 */
@Component({
  selector: 'app-hero',
  imports: [ParallaxDirective, HighwayStageComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'on-dark', 'data-hero': '', '[class.has-photo]': '!!photo()' },
  template: `
    <div class="scene" aria-hidden="true">
      @if (photo()) {
        <div class="scene__stripes stripes"></div>
      } @else {
        <app-highway-stage class="scene__stage" />
      }
    </div>
    <div class="wrap hero__inner">
      <div class="hero__copy">
        @if (eyebrow(); as e) {
          <p class="eyebrow">{{ e }}</p>
        }
        <h1 class="hero__title">{{ title() }}</h1>
        @if (lead(); as l) {
          <p class="hero__lead">{{ l }}</p>
        }
        <div class="hero__actions btn-row"><ng-content /></div>
      </div>
      @if (photo(); as p) {
        <figure class="hero__photo">
          <img
            appParallax
            [speed]="-0.12"
            [src]="p.src"
            [attr.srcset]="p.srcset ?? null"
            sizes="(min-width: 60rem) 34vw, 90vw"
            [width]="p.width"
            [height]="p.height"
            [alt]="imageAlt()"
            fetchpriority="high"
          />
        </figure>
      }
    </div>
  `,
  styleUrl: './hero.scss',
})
export class HeroComponent {
  readonly title = input.required<string>();
  readonly lead = input<string>();
  readonly eyebrow = input<string>();
  /** Kept for existing call sites; only slots with a real photograph render one. */
  readonly sign = input<string>();
  readonly image = input<ImageKey | null>(null);
  readonly imageAlt = input('');
  readonly size = input<'home' | 'page'>('page');
  /** Camera position on the homepage route, 0 (front three-quarter) → 1 (behind, down the highway). */
  readonly shot = input(0);
  protected readonly photo = computed(() => {
    const key = this.image();
    return key ? IMAGES[key] : null;
  });

  private readonly stage = viewChild(HighwayStageComponent);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly doc = inject(DOCUMENT);

  constructor() {
    const destroyRef = inject(DestroyRef);
    if (!isPlatformBrowser(inject(PLATFORM_ID))) return;

    afterNextRender(() => {
      const win = this.doc.defaultView!;
      const el = this.host.nativeElement;
      let queued = false;
      const read = () => {
        queued = false;
        const start = Math.min(1, Math.max(0, this.shot()));
        // Drift on toward the far end of the route; the last shot holds still.
        const drift = Math.min(DRIFT, 1 - start);
        const rect = el.getBoundingClientRect();
        const passed = Math.min(1, Math.max(0, -rect.top / Math.max(1, rect.height)));
        this.stage()?.setProgress(start + drift * passed);
      };
      const onScroll = () => {
        if (!queued) {
          queued = true;
          win.requestAnimationFrame(read);
        }
      };
      win.addEventListener('scroll', onScroll, { passive: true });
      destroyRef.onDestroy(() => win.removeEventListener('scroll', onScroll));
      read();
    });
  }
}
