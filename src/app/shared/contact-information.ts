import { ChangeDetectionStrategy, Component } from '@angular/core';
import { LINKS } from '../core/links';
import { SITE } from '../core/site.config';

@Component({
  selector: 'app-contact-information',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <dl class="contact">
      <div>
        <dt>Head office</dt>
        <dd>
          <a class="contact__place" [href]="links.map" target="_blank" rel="noopener" aria-label="Open the head office in Google Maps">
            <address>
              {{ site.name }}<br />
              @for (line of site.address.lines; track line) {
                {{ line }}<br />
              }
            </address>
          </a>
          <p class="contact__actions">
            <a class="text-link" [href]="links.directions" target="_blank" rel="noopener">Get directions</a>
            <a class="text-link" [href]="links.map" target="_blank" rel="noopener">Open in Google Maps</a>
          </p>
        </dd>
      </div>
      <div>
        <dt>Phone</dt>
        <dd>
          @for (p of site.phones; track p.tel) {
            <a class="contact__big" [href]="links.tel(p.tel)" [attr.aria-label]="'Call ' + p.display">{{ p.display }}</a>
          }
        </dd>
      </div>
      <div>
        <dt>Email</dt>
        <dd>
          <a class="contact__big contact__email" [href]="links.mail('Enquiry from nsrl.in')">{{ site.email }}</a>
        </dd>
      </div>
      <div>
        <dt>Save our details</dt>
        <dd>
          <a class="text-link" [href]="links.contactCard" [attr.download]="links.contactCardName">Add NSRL to your phone’s contacts</a>
        </dd>
      </div>
      @if (site.whatsappNumber; as wa) {
        <div>
          <dt>WhatsApp</dt>
          <dd>
            <a class="text-link" [href]="'https://wa.me/' + wa" rel="noopener" target="_blank">Message us on WhatsApp</a>
          </dd>
        </div>
      }
    </dl>
  `,
  styles: `
    .contact > div {
      padding-block: 1.25rem;
      border-top: 2px solid var(--ink);
    }
    dt {
      margin-bottom: 0.35rem;
      font-weight: 600;
      color: var(--muted);
    }
    address {
      font-style: normal;
    }
    .contact__place {
      display: block;
      width: fit-content;
      text-decoration: none;
      color: inherit;
    }
    .contact__place:hover address,
    .contact__place:focus-visible address {
      text-decoration: underline;
      text-decoration-color: var(--signal);
      text-decoration-thickness: 2px;
      text-underline-offset: 0.25em;
    }
    .contact__actions {
      display: flex;
      flex-wrap: wrap;
      gap: 0.4rem 1.25rem;
      margin-top: 0.6rem;
    }
    .contact__big {
      display: block;
      width: fit-content;
      padding-block: 0.3rem;
      font-stretch: 78%;
      font-weight: 750;
      font-size: var(--step-2);
      line-height: 1.15;
      text-decoration: none;
      background: linear-gradient(var(--signal), var(--signal)) left bottom / 0 4px no-repeat;
      transition: background-size 0.3s var(--ease);
    }
    .contact__big:hover,
    .contact__big:focus-visible {
      background-size: 100% 4px;
    }
    .contact__email {
      font-size: clamp(1.25rem, 0.9rem + 1.8vw, 2rem);
      overflow-wrap: anywhere;
    }
  `,
})
export class ContactInformationComponent {
  protected readonly site = SITE;
  protected readonly links = LINKS;
}
