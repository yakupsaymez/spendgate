/** FINANCE: envelopes, limits and reversals (E1–E5, L1–L4). */
export const budget = {
  listLabel: "Zarflar",
  paneLabel: "Seçili zarf",
  periods: { label: "Dönem", all: "Tüm dönemler" },
  envelopeOf: (department: string, period: string) => `${department} · ${period}`,
  available: "kullanılabilir",
  usedOf: (percent: string) => `kullanılabilir · ${percent}`,
  breakdown: {
    limit: "Limit",
    reserved: "bloke",
    ledger: "defter",
    available: "kullanılabilir",
  },
  limitEdit: {
    label: "Yeni limit",
    after: (amount: string) => `Kaydedilirse kullanılabilir: ${amount}`,
    below: "Bu limit bloke ve defter toplamının altında; kaydedilemez.",
  },
  postings: "Deftere işlenenler",
  reversals: "Ters kayıtlar",
  noPostings: "Bu zarfta deftere işlenmiş belge yok.",
  noReversals: "Bu zarfta ters kayıt yok.",
  empty: "Henüz zarf yok. Zarf limitiyle ilk zarfı açın.",
  by: (actor: string, at: string) => `${actor} · ${at}`,
  limitForm: {
    title: "Zarf limiti",
    department: "Departman",
    period: "Dönem",
    limit: "Limit (₺)",
    limitHint: "Örnek: 10.000,00",
    invalidLimit: { what: "Limit okunamadı.", fix: "Tutarı 10.000,00 biçiminde girin." },
    year: "Yıl",
    month: "Ay",
  },
  reverse: {
    title: "Ters kayıt atılsın mı?",
    intro: (amount: string) =>
      `${amount} tutarında ters kayıt atılır ve orijinal ayın zarfına iade edilir. Kısmi ters kayıt yoktur; bu işlem geri alınamaz.`,
    reason: "Gerekçe (zorunlu)",
  },
};
