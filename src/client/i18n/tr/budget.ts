export const budget = {
  envelopes: {
    title: "Bütçe zarfları",
    period: "Görüntülenen dönem",
    envelopeOf: (department: string) => `${department} zarfı`,
    limit: "Limit",
    reserved: "Rezerve",
    ledger: "Defter (net)",
    available: "Kullanılabilir",
    usage: "Kullanım",
    empty: "Henüz zarf yok. İlk limiti belirleyin.",
  },
  limitForm: {
    title: "Zarf limiti",
    department: "Departman",
    period: "Dönem",
    limit: "Limit (TL)",
    limitHint: "Örnek: 10.000,00",
    invalidLimit: { what: "Limit okunamadı.", fix: "Tutarı 10.000,00 biçiminde girin." },
    invalidPeriod: { what: "Dönem okunamadı.", fix: "Ayı YYYY-AA biçiminde seçin." },
  },
  reverse: {
    title: "Ters kayıt",
    intro: (amount: string) =>
      `${amount} tutarında ters kayıt atılır ve orijinal ayın zarfına iade edilir. Kısmi ters kayıt yoktur.`,
    reason: "Gerekçe (zorunlu)",
  },
};
