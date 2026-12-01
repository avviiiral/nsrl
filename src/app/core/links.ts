import { environment } from '../../environments/environment';
import { City, SITE } from './site.config';

/**
 * Every way to reach NSRL, as a link: phone, email, the head office on a map,
 * directions to it, and a contact card for the phone's address book. Built
 * only from the verified facts in site.config, so a change there is a change
 * everywhere.
 */

const place = encodeURIComponent(SITE.address.mapQuery);

/** Escape a value for a vCard property (RFC 6350 §3.4). */
const v = (s: string) => s.replace(/\\/g, '\\\\').replace(/,/g, '\\,').replace(/;/g, '\\;');

function contactCard(): string {
  const lines = [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `FN:${v(SITE.name)}`,
    `ORG:${v(SITE.name)}`,
    ...SITE.phones.map((p) => `TEL;TYPE=WORK,VOICE${p.primary ? ',PREF' : ''}:${p.tel}`),
    `EMAIL;TYPE=WORK:${SITE.email}`,
    `ADR;TYPE=WORK:;;${v(SITE.address.street)};${v(SITE.address.city)};${v(SITE.address.region)};;India`,
    `URL:${environment.siteUrl}`,
    `NOTE:${v(SITE.tagline)}`,
    'END:VCARD',
  ];
  return lines.join('\r\n');
}

/** Opening line for a WhatsApp chat, so the team knows where the message came from. */
const WHATSAPP_HELLO = 'Hello NSRL, I have a transport requirement (via nsrl.in).';

export const LINKS = {
  tel: (tel: string) => `tel:${tel}`,
  /** WhatsApp chat with a number in international format without '+', e.g. 919893133019. */
  whatsapp: (number: string, text = WHATSAPP_HELLO) => `https://wa.me/${number}?text=${encodeURIComponent(text)}`,
  /** mailto: with an optional subject line filled in. */
  mail: (subject?: string) => `mailto:${SITE.email}${subject ? `?subject=${encodeURIComponent(subject)}` : ''}`,
  /** The head office on Google Maps. */
  map: `https://www.google.com/maps/search/?api=1&query=${place}`,
  /** Directions to the head office from wherever the visitor is. */
  directions: `https://www.google.com/maps/dir/?api=1&destination=${place}`,
  /** For the embedded map on the contact page. */
  mapEmbed: `https://www.google.com/maps?q=${place}&output=embed`,
  /** One tap adds NSRL, with every number, the email and the address, to the phone's contacts. */
  contactCard: `data:text/vcard;charset=utf-8,${encodeURIComponent(contactCard())}`,
  contactCardName: 'North-South-Roadlines.vcf',
};

/** Router link to a city on the network map: /network?city=pune#map. */
export function cityLink(c: City): { path: string; queryParams: { city: string }; fragment: string } {
  return { path: '/network', queryParams: { city: c.id }, fragment: 'map' };
}
