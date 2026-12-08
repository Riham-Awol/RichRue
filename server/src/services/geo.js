// Countries, regions and job-location eligibility relative to the *signed-in user's* country.
const LIST = {
  Africa: 'Algeria,Angola,Benin,Botswana,Burkina Faso,Burundi,Cabo Verde,Cameroon,Central African Republic,Chad,Comoros,Congo,Democratic Republic of the Congo,Côte d\'Ivoire,Djibouti,Egypt,Equatorial Guinea,Eritrea,Eswatini,Ethiopia,Gabon,Gambia,Ghana,Guinea,Guinea-Bissau,Kenya,Lesotho,Liberia,Libya,Madagascar,Malawi,Mali,Mauritania,Mauritius,Morocco,Mozambique,Namibia,Niger,Nigeria,Rwanda,São Tomé and Príncipe,Senegal,Seychelles,Sierra Leone,Somalia,South Africa,South Sudan,Sudan,Tanzania,Togo,Tunisia,Uganda,Zambia,Zimbabwe',
  Europe: 'Albania,Andorra,Austria*,Belarus,Belgium*,Bosnia and Herzegovina,Bulgaria*,Croatia*,Cyprus*,Czechia*,Denmark*,Estonia*,Finland*,France*,Germany*,Greece*,Hungary*,Iceland,Ireland*,Italy*,Kosovo,Latvia*,Liechtenstein,Lithuania*,Luxembourg*,Malta*,Moldova,Monaco,Montenegro,Netherlands*,North Macedonia,Norway,Poland*,Portugal*,Romania*,Russia,San Marino,Serbia,Slovakia*,Slovenia*,Spain*,Sweden*,Switzerland,Ukraine,United Kingdom',
  'Middle East': 'Bahrain,Iran,Iraq,Israel,Jordan,Kuwait,Lebanon,Oman,Palestine,Qatar,Saudi Arabia,Syria,Turkey,United Arab Emirates,Yemen',
  Asia: 'Afghanistan,Armenia,Azerbaijan,Bangladesh,Bhutan,Brunei,Cambodia,China,Georgia,Hong Kong,India,Indonesia,Japan,Kazakhstan,Kyrgyzstan,Laos,Malaysia,Maldives,Mongolia,Myanmar,Nepal,North Korea,Pakistan,Philippines,Singapore,South Korea,Sri Lanka,Taiwan,Tajikistan,Thailand,Timor-Leste,Turkmenistan,Uzbekistan,Vietnam',
  'North America': 'Canada,Mexico,United States',
  'Latin America': 'Antigua and Barbuda,Argentina,Bahamas,Barbados,Belize,Bolivia,Brazil,Chile,Colombia,Costa Rica,Cuba,Dominica,Dominican Republic,Ecuador,El Salvador,Grenada,Guatemala,Guyana,Haiti,Honduras,Jamaica,Nicaragua,Panama,Paraguay,Peru,Saint Kitts and Nevis,Saint Lucia,Saint Vincent and the Grenadines,Suriname,Trinidad and Tobago,Uruguay,Venezuela',
  Oceania: 'Australia,Fiji,Kiribati,Marshall Islands,Micronesia,Nauru,New Zealand,Palau,Papua New Guinea,Samoa,Solomon Islands,Tonga,Tuvalu,Vanuatu',
};

export const COUNTRIES = Object.entries(LIST).flatMap(([region, s]) => s.split(',').map((raw) => ({ name: raw.replace('*', ''), region, eu: raw.endsWith('*') })))
  .sort((a, b) => a.name.localeCompare(b.name));
const byName = new Map(COUNTRIES.map((c) => [c.name.toLowerCase(), c]));
const ALIASES = { usa: 'United States', us: 'United States', 'u.s.': 'United States', 'united states of america': 'United States', america: 'United States', uk: 'United Kingdom', 'great britain': 'United Kingdom', britain: 'United Kingdom', england: 'United Kingdom', uae: 'United Arab Emirates', drc: 'Democratic Republic of the Congo', 'ivory coast': 'Côte d\'Ivoire', 'czech republic': 'Czechia', holland: 'Netherlands', 'south korea': 'South Korea', korea: 'South Korea', ksa: 'Saudi Arabia' };

export function findCountry(name) {
  const n = String(name || '').trim().toLowerCase();
  if (!n) return null;
  return byName.get(n) || byName.get(String(ALIASES[n] || '').toLowerCase()) || null;
}

/** Region labels that cover a country (used to read "EMEA only", "Africa", "Americas", ...). */
export function regionsOf(country) {
  const c = findCountry(country);
  if (!c) return [];
  const r = [c.region];
  if (['Europe', 'Middle East', 'Africa'].includes(c.region)) r.push('EMEA');
  if (['Asia', 'Oceania'].includes(c.region)) r.push('APAC');
  if (['North America', 'Latin America'].includes(c.region)) r.push('Americas');
  if (c.region === 'Latin America') r.push('LATAM');
  if (c.eu) r.push('EU');
  return r;
}

const REGION_WORDS = {
  EU: /\b(EU|European Union|EEA)\b/, Europe: /\bEurope(an)?\b/, EMEA: /\bEMEA\b/, Africa: /\bAfrica(n)?\b/, APAC: /\b(APAC|Asia[- ]Pacific)\b/, Asia: /\bAsia\b/,
  'North America': /\bNorth America\b/, Americas: /\bAmericas\b/, LATAM: /\b(LATAM|Latin America|South America)\b/, 'Middle East': /\b(Middle East|MENA|GCC)\b/, Oceania: /\b(Oceania|ANZ)\b/,
};
const WORLDWIDE = /(worldwide|anywhere in the world|work from anywhere|globally|global(ly)? remote|any location|all countries|location[- ]independent|remote \(anywhere\)|^anywhere$)/i;

const esc = (n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function countryRx(c) {
  const names = [c.name, ...Object.entries(ALIASES).filter(([, v]) => v === c.name).map(([k]) => k)];
  const long = names.filter((n) => n.replace(/\./g, '').length > 3);
  const short = names.filter((n) => n.replace(/\./g, '').length <= 3).map((n) => n.toUpperCase());
  const a = new RegExp(`(?<![a-z])(${long.map(esc).join('|')})(?![a-z])`, 'i');
  const b = short.length ? new RegExp(`(?<![A-Za-z])(${short.map(esc).join('|')})(?![A-Za-z])`) : null; // "US", "UK" only in capitals
  return { test: (t) => a.test(t) || (b ? b.test(t) : false) };
}

/** Countries / regions explicitly named in a piece of text. */
export function namedPlaces(text) {
  const countries = COUNTRIES.filter((c) => countryRx(c).test(text)).map((c) => c.name);
  const regions = Object.entries(REGION_WORDS).filter(([, rx]) => rx.test(text)).map(([k]) => k);
  return { countries, regions };
}

/**
 * Can someone living in `country` apply? Returns 'yes' | 'likely' | 'no' | 'unknown'.
 * `job` needs: location, remoteScope, locationRestrictions, workAuthorization, workplaceType, visaSponsorship.
 * `text` (optional) is the full posting, used for "worldwide"/country mentions.
 */
export function eligibility(job, country, text = '') {
  const c = findCountry(country);
  if (!c) return 'unknown';
  const regions = regionsOf(c.name);
  const restrictText = [job.remoteScope, ...(job.locationRestrictions || []), job.workAuthorization].filter(Boolean).join(' ; ');
  const locText = `${job.location || ''}`;
  const all = `${locText} ; ${restrictText} ; ${text}`;
  const mine = countryRx(c);

  if (mine.test(`${locText} ${restrictText}`)) return 'yes';
  const restr = namedPlaces(restrictText);
  if (restr.countries.length || restr.regions.length) {
    if (restr.regions.some((r) => regions.includes(r))) return 'likely';
    if (WORLDWIDE.test(restrictText)) return 'yes';
    return 'no';
  }
  if (WORLDWIDE.test(all)) return 'yes';
  if (job.workplaceType === 'remote') {
    const loc = namedPlaces(locText);
    if (loc.regions.some((r) => regions.includes(r))) return 'likely';
    if (loc.countries.length || loc.regions.length) return 'no';
    if (text && mine.test(text)) return 'likely';
    return 'unknown';
  }
  const loc = namedPlaces(locText);
  if (loc.countries.length || loc.regions.length) {
    if (loc.regions.some((r) => regions.includes(r)) && !loc.countries.length) return 'likely';
    return job.visaSponsorship === 'yes' ? 'likely' : 'no';
  }
  return 'unknown';
}

export const isWorldwide = (text) => WORLDWIDE.test(String(text || ''));

export const ELIGIBILITY_LABEL = { yes: 'Open to applicants in', likely: 'Probably open to applicants in', no: 'Restricted – may exclude', unknown: 'Eligibility unclear for' };
