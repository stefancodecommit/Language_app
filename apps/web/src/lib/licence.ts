/** Readable names and links for licence ids such as `CC-BY-2.0-FR`. */
const CC = /^CC-(BY(?:-SA)?)-(\d\.\d)(?:-([A-Z]{2}))?$/;

export function licenceInfo(id: string): { label: string; url?: string } {
  const cc = CC.exec(id);
  if (cc) {
    const [, kind, version, country] = cc;
    return {
      label: ['CC', kind, version, country].filter(Boolean).join(' '),
      url: `https://creativecommons.org/licenses/${kind!.toLowerCase()}/${version}/${country ? `${country.toLowerCase()}/` : ''}`,
    };
  }
  if (id === 'CC0-1.0')
    return { label: 'CC0 1.0', url: 'https://creativecommons.org/publicdomain/zero/1.0/' };
  if (id === 'public-domain') return { label: 'publiek domein' };
  return { label: id };
}
