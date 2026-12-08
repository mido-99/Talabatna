const linkParam = 'link';

export function readFamilyLinkFromUrl(): string | null {
  const link = new URL(window.location.href).searchParams.get(linkParam);
  return link === null || link === '' ? null : link;
}

export function removeFamilyLinkFromUrl(): void {
  const url = new URL(window.location.href);
  if (!url.searchParams.has(linkParam)) {
    return;
  }
  url.searchParams.delete(linkParam);
  window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
}

export function buildFamilyLink(secret: string): string {
  const url = new URL(window.location.href);
  url.search = '';
  url.hash = '';
  url.searchParams.set(linkParam, secret);
  return url.toString();
}
