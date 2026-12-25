/**
 * Strict email validation, disposable/temporary domain blocking, and canonical
 * duplicate detection for PillSync authentication (100% offline-ready).
 */

export const DISPOSABLE_EMAIL_DOMAINS: ReadonlySet<string> = new Set([
  // Mailinator family
  'mailinator.com',
  'mailinator.net',
  'mailinator.org',
  'mailinator2.com',
  'sogetthis.com',
  'binkmail.com',
  'bobmail.info',
  'safetymail.info',
  'suremail.info',
  'thisisnotmyrealemail.com',
  'tradermail.info',
  // Guerrilla Mail family
  'guerrillamail.com',
  'guerrillamail.net',
  'guerrillamail.org',
  'guerrillamail.biz',
  'guerrillamail.de',
  'guerrillamail.info',
  'guerrillamailblock.com',
  'sharklasers.com',
  'grr.la',
  'pokemail.net',
  'spam4.me',
  // 10 Minute Mail family
  '10minutemail.com',
  '10minutemail.net',
  '10minutemail.org',
  '10minutemail.co.uk',
  '10minutemail.de',
  '10minemail.com',
  '20minutemail.com',
  '20minutemail.it',
  'minutemail.com',
  'tempmail.com',
  'tempmail.net',
  'tempmail.org',
  'tempmail.de',
  'tempmail.plus',
  'tempmail.io',
  'temp-mail.org',
  'temp-mail.io',
  'temp-mail.ru',
  'temp-mail.de',
  'tmpmail.org',
  'tmpmail.net',
  'tempmailo.com',
  'tempmailaddress.com',
  'tempr.email',
  'tempail.com',
  'tempinbox.com',
  'temporarily.de',
  'temporaryemail.net',
  'temporaryemail.us',
  'temporaryforwarding.com',
  'temporaryinbox.com',
  'temporarymailaddress.com',
  // YOPmail family
  'yopmail.com',
  'yopmail.fr',
  'yopmail.net',
  'cool.fr.nf',
  'jetable.fr.nf',
  'nospam.ze.tc',
  'nomail.xl.cx',
  'mega.zik.dj',
  'speed.1s.fr',
  'courriel.fr.nf',
  'moncourrier.fr.nf',
  'monemail.fr.nf',
  'monmail.fr.nf',
  // Trash / throwaway / burner families
  'trashmail.com',
  'trashmail.net',
  'trashmail.org',
  'trashmail.me',
  'trashmail.at',
  'trashmail.de',
  'trashmail.ws',
  'trash-mail.com',
  'trash-mail.at',
  'trash-mail.de',
  'throwaway.email',
  'throwawaymail.com',
  'throwam.com',
  'fakeinbox.com',
  'fakemail.net',
  'fakemailgenerator.com',
  'dispostable.com',
  'disposableemailaddresses.com',
  'discard.email',
  'discardmail.com',
  'discardmail.de',
  'getnada.com',
  'nada.email',
  'nada.ltd',
  'inboxes.com',
  'maildrop.cc',
  'mailnesia.com',
  'mailsac.com',
  'mohmal.com',
  'mohmal.in',
  'mohmal.im',
  'emailondeck.com',
  'burnermail.io',
  'inboxkitten.com',
  'harakirimail.com',
  'mytrashmail.com',
  'mailcatch.com',
  'mailnull.com',
  'mailscrap.com',
  'mailshell.com',
  'mailsiphon.com',
  'mailtemp.info',
  'mailtothis.com',
  'mintemail.com',
  'mytemp.email',
  'mytempmail.com',
  'spamgourmet.com',
  'spambox.us',
  'spamfree24.org',
  'spamherelots.com',
  'spamspot.com',
  'spamthisplease.com',
  'meltmail.com',
  'moakt.com',
  'moakt.ws',
  'moakt.cc',
  'dropmail.me',
  'emkei.cz',
  'filzmail.com',
  'getairmail.com',
  'gishpuppy.com',
  'hidemail.de',
  'incognitomail.org',
  'incognitomail.com',
  'instantemailaddress.com',
  'jetable.org',
  'kasmail.com',
  'mail-temporaire.fr',
  'mailexpire.com',
  'mailin8r.com',
  'mailinator.us',
  'mailmoat.com',
  'mailnator.com',
  'mailzilla.com',
  'mt2014.com',
  'mt2015.com',
  'no-spam.ws',
  'nowmymail.com',
  'objectmail.com',
  'oneoffemail.com',
  'otherinbox.com',
  'owlpic.com',
  'pookmail.com',
  'proxymail.eu',
  'rcpt.at',
  'recode.me',
  'rtrtr.com',
  'selfdestructingmail.com',
  'sendspamhere.com',
  'sharedmailbox.org',
  'shortmail.net',
  'sneakemail.com',
  'soodonims.com',
  'spambog.com',
  'spambog.de',
  'spambog.ru',
  'spamex.com',
  'spamkill.info',
  'superrito.com',
  'teleworm.us',
  'dayrep.com',
  'armyspy.com',
  'cuvox.de',
  'einrot.com',
  'fleckens.hu',
  'gustr.com',
  'jourrapide.com',
  'rhyta.com',
  'tmail.ws',
  'tmail.com',
  'trbvm.com',
  'trbvn.com',
  'wegwerfmail.de',
  'wegwerfmail.net',
  'wegwerfmail.org',
  'wh4f.org',
  'zehnminuten.de',
  'zippymail.info',
  'zoemail.org',
  'e4ward.com',
  'emailfake.com',
  'generator.email',
  'guerrillamail.io',
  'internxt.com',
  'mailgw.com',
  'mailpoof.com',
  'mbox.re',
  'nwldx.com',
  'spam.la',
  'temp.email',
  'tempemail.com',
  'tempemail.net',
  'tmailor.com',
  'vomoto.com',
]);

export const RESERVED_OR_FAKE_DOMAINS: ReadonlySet<string> = new Set([
  'example.com',
  'example.org',
  'example.net',
  'example.edu',
  'test.com',
  'test.org',
  'test.net',
  'testing.com',
  'fake.com',
  'fake.org',
  'fake.net',
  'fakemail.com',
  'dummy.com',
  'sample.com',
  'invalid.com',
  'none.com',
  'null.com',
  'noreply.com',
  'no-reply.com',
  'asdf.com',
  'asdfg.com',
  'qwerty.com',
  'abc.com',
  'abcd.com',
  'xyz.com',
  'domain.com',
  'yourdomain.com',
  'mydomain.com',
  'email.test',
  'localhost.com',
]);

const RESERVED_TLDS: ReadonlySet<string> = new Set([
  'invalid',
  'local',
  'localhost',
  'test',
  'example',
  'onion',
  'internal',
  'lan',
  'home',
]);

const GMAIL_DOMAINS: ReadonlySet<string> = new Set([
  'gmail.com',
  'googlemail.com',
]);

const LOCAL_PART_REGEX = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+$/;
const DOMAIN_LABEL_REGEX = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const TLD_REGEX = /^[a-z]{2,24}$/;

export interface EmailValidationResult {
  valid: boolean;
  normalized: string;
  canonical: string;
  error?: string;
  code?:
    | 'empty'
    | 'format'
    | 'reserved_domain'
    | 'disposable_domain'
    | 'duplicate';
}

export function normalizeEmail(raw: string): string {
  return (raw || '').trim().toLowerCase();
}

/**
 * Returns a canonical form of an email address for duplicate checking:
 * - lowercases & trims
 * - normalizes googlemail.com -> gmail.com
 * - strips dots and +tags for Gmail
 * - strips +tags for all other providers
 */
export function canonicalizeEmail(raw: string): string {
  const normalized = normalizeEmail(raw);
  const atIdx = normalized.lastIndexOf('@');
  if (atIdx <= 0 || atIdx === normalized.length - 1) return normalized;

  let local = normalized.slice(0, atIdx);
  let domain = normalized.slice(atIdx + 1);

  if (GMAIL_DOMAINS.has(domain)) {
    domain = 'gmail.com';
    const plusIdx = local.indexOf('+');
    if (plusIdx > 0) local = local.slice(0, plusIdx);
    local = local.replace(/\./g, '');
  } else {
    const plusIdx = local.indexOf('+');
    if (plusIdx > 0) local = local.slice(0, plusIdx);
  }

  return `${local}@${domain}`;
}

function matchesDomainSet(domain: string, set: ReadonlySet<string>): boolean {
  const clean = domain.toLowerCase().replace(/\.$/, '');
  if (!clean) return false;
  if (set.has(clean)) return true;

  const parts = clean.split('.');
  for (let i = 1; i < parts.length - 1; i++) {
    const parent = parts.slice(i).join('.');
    if (set.has(parent)) return true;
  }
  return false;
}

export function isDisposableEmailDomain(domain: string): boolean {
  return matchesDomainSet(domain, DISPOSABLE_EMAIL_DOMAINS);
}

export function isReservedOrFakeDomain(domain: string): boolean {
  const clean = domain.toLowerCase().replace(/\.$/, '');
  if (matchesDomainSet(clean, RESERVED_OR_FAKE_DOMAINS)) return true;
  const parts = clean.split('.');
  const tld = parts[parts.length - 1] || '';
  if (RESERVED_TLDS.has(tld)) return true;
  return false;
}

function validateBaseSyntax(raw: string): EmailValidationResult & { domain: string } {
  const normalized = normalizeEmail(raw);
  const canonical = canonicalizeEmail(normalized);

  if (!normalized) {
    return {
      valid: false,
      normalized,
      canonical,
      domain: '',
      code: 'empty',
      error: 'Please enter your email address.',
    };
  }

  if (normalized.length > 254 || /\s/.test(normalized)) {
    return {
      valid: false,
      normalized,
      canonical,
      domain: '',
      code: 'format',
      error: 'Please enter a valid email address.',
    };
  }

  const parts = normalized.split('@');
  if (parts.length !== 2) {
    return {
      valid: false,
      normalized,
      canonical,
      domain: '',
      code: 'format',
      error: 'Please enter a valid email address.',
    };
  }

  const [local, domain] = parts;
  if (
    !local ||
    local.length > 64 ||
    local.startsWith('.') ||
    local.endsWith('.') ||
    local.includes('..') ||
    !LOCAL_PART_REGEX.test(local)
  ) {
    return {
      valid: false,
      normalized,
      canonical,
      domain,
      code: 'format',
      error: 'Please enter a valid email address.',
    };
  }

  const labels = domain.split('.');
  if (
    !domain ||
    domain.length > 253 ||
    labels.length < 2 ||
    labels.some((label) => !DOMAIN_LABEL_REGEX.test(label))
  ) {
    return {
      valid: false,
      normalized,
      canonical,
      domain,
      code: 'format',
      error: 'Please enter a valid email domain (for example, name@gmail.com).',
    };
  }

  const tld = labels[labels.length - 1];
  if (!TLD_REGEX.test(tld)) {
    return {
      valid: false,
      normalized,
      canonical,
      domain,
      code: 'format',
      error: 'Please enter a valid email domain (for example, name@gmail.com).',
    };
  }

  return { valid: true, normalized, canonical, domain };
}

/**
 * Validates an email for Login (syntax check only, so existing accounts are never locked out).
 */
export function validateEmailForLogin(rawEmail: string): EmailValidationResult {
  const { domain: _domain, ...result } = validateBaseSyntax(rawEmail);
  return result;
}

/**
 * Validates an email for Sign Up:
 * 1. Strict RFC-friendly syntax & real TLD
 * 2. Blocks placeholder / test / example / reserved domains
 * 3. Blocks known temporary / disposable email domains (including subdomains)
 * 4. Blocks duplicate accounts (exact + canonical alias match)
 */
export function validateEmailForSignup(
  rawEmail: string,
  existingEmails: string[] = []
): EmailValidationResult {
  const base = validateBaseSyntax(rawEmail);
  if (!base.valid) {
    return {
      valid: false,
      normalized: base.normalized,
      canonical: base.canonical,
      code: base.code,
      error: base.error,
    };
  }

  if (isReservedOrFakeDomain(base.domain)) {
    return {
      valid: false,
      normalized: base.normalized,
      canonical: base.canonical,
      code: 'reserved_domain',
      error: 'Please use your real email address, not an example or test domain.',
    };
  }

  if (isDisposableEmailDomain(base.domain)) {
    return {
      valid: false,
      normalized: base.normalized,
      canonical: base.canonical,
      code: 'disposable_domain',
      error:
        'Temporary or disposable email addresses are not allowed. Please use a permanent email address.',
    };
  }

  for (const existing of existingEmails) {
    const existingNorm = normalizeEmail(existing);
    if (!existingNorm) continue;
    if (existingNorm === base.normalized || canonicalizeEmail(existingNorm) === base.canonical) {
      return {
        valid: false,
        normalized: base.normalized,
        canonical: base.canonical,
        code: 'duplicate',
        error: 'An account with this email address already exists. Please log in.',
      };
    }
  }

  return {
    valid: true,
    normalized: base.normalized,
    canonical: base.canonical,
  };
}
