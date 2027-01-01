const ONES = ["", "'i", "'si", "'ü", "'ü", "'i", "'sı", "'si", "'i", "'u"];
const TENS = ["", "'u", "'si", "'u", "'ı", "'si", "'ı", "'i", "'i", "'ı"];

/** The accusative suffix of a count as it is read aloud: 9'u, 7'si, 10'u, 100'ü. */
export function countSuffix(count: number): string {
  return ONES[count % 10] || TENS[Math.floor(count / 10) % 10] || "'ü";
}

const twoDigits = (n: number) => String(n).padStart(2, "0");

/** APPROVER page: no account, the link is the credential; roles only, never names or e-mail. */
export const approval = {
  title: "Fatura onayı",
  loading: "Fatura yükleniyor…",
  notLoaded: "Fatura alınamadı.",
  tooMany: "Kısa sürede çok fazla deneme yapıldı. Birkaç dakika bekleyip yeniden deneyin.",
  awaiting: "Onay bekliyor",
  budgetOf: (department: string, month: string) => `${department} · ${month} bütçesi`,
  deadline: "Son karar",
  istanbul: "İstanbul",
  remaining: (hours: number, minutes: number) => `${hours} sa ${twoDigits(minutes)} dk kaldı`,
  amount: "Tutar (KDV hariç)",
  withVat: (gross: string, vat: string) => `KDV dahil ${gross} · KDV ${vat}`,
  withheld: (withheld: string, payable: string) => `Tevkifat ${withheld} · Ödenecek ${payable}`,
  roles: { PRIMARY: "asıl onaycı", BACKUP: "yedek onaycı" },
  actors: { OPERATOR: "operatör", FINANCE: "finans", SYSTEM: "sistem" },
  yourRole: (role: string) => `Rolünüz: ${role}.`,
  expired: "Onay süresi doldu; operatörden belgeyi yeniden onaya sunmasını isteyin.",
  ask: {
    approve: {
      title: "Fatura onaylansın mı?",
      text: (amount: string) => `Onaylarsanız ${amount} deftere işlenir. İlk karar kesindir.`,
    },
    reject: {
      title: "Fatura reddedilsin mi?",
      text: "Reddederseniz tutar bütçeye geri döner.",
      final: "Geri alınamaz.",
    },
    sending: "Karar gönderiliyor…",
    noAnswer: "Sunucudan yanıt gelmedi; karar kaydedilmiş olabilir. Yeniden deneyin.",
  },
  gatePassed: (count: number) =>
    `Kontrol kapısından geçti · ${count} kontrolün ${count}${countSuffix(count)} tutuyor`,
  fits: "Bütçeye sığıyor.",
  corrected: {
    fields: (count: number) => `Elle düzeltildi: ${count} alan`,
    plain: "Elle düzeltildi",
    department: "Departman değiştirildi",
  },
  history: "Düzeltme geçmişi",
  historyColumns: { field: "Alan", before: "Eski", after: "Yeni", actor: "Kim", at: "Ne zaman" },
  items: {
    title: "Kalemler",
    item: "Kalem",
    net: "Net",
    discount: (amount: string) => `iskonto ${amount}`,
    vat: (rate: string) => `${rate} KDV`,
    withholding: (ratio: string) => `tevkifat ${ratio}`,
    lineTotal: "Satır toplamı",
    documentDiscount: "Belge iskontosu",
    netTotal: "Net toplam",
  },
  /** The invoice's own pane; what is not here it shares with documents.preview and .einvoice. */
  invoice: {
    show: "Faturayı göster",
    inNewTab: "yeni sekmede açılır",
    title: "Fatura",
    gross: "KDV dahil toplam",
    neverStored: "Bu belgenin dosyası saklanmadı.",
    removed: "Saklama süresi dolduğu için dosya kaldırıldı.",
    zoom: {
      out: "Uzaklaştır",
      in: "Yakınlaştır",
      fit: "Sığdır",
      level: (percent: number) => `%${percent}`,
      window:
        "Faturanın görüntüsü. Yakınlaştırmak için Ctrl ya da Cmd ile tekerleği çevirin; büyükken sürükleyin.",
      phoneWindow:
        "Faturanın görüntüsü. İki parmakla ya da çift dokunuşla yakınlaştırın; büyükken sürükleyin.",
    },
  },
  facts: {
    invoiceNo: "Fatura no",
    vkn: "VKN",
    tckn: "TCKN",
    invoiceDate: "Fatura tarihi",
    source: "Kaynak",
    einvoice: "e-Fatura",
    profiles: { TEMELFATURA: "temel", TICARIFATURA: "ticari" },
    types: { SATIS: "satış", TEVKIFAT: "tevkifat" },
    signer: "İmzalayan",
    signerVkn: "İmzalayan VKN",
    signerTckn: "İmzalayan TCKN",
  },
  receipt: {
    title: "Karar kaydedildi",
    approved: (amount: string) => `${amount} deftere işlendi.`,
    rejected: (amount: string) => `${amount} bütçeye geri döndü.`,
    submittedBy: "Sunan",
    approvedBy: "Onaylayan",
    rejectedBy: "Reddeden",
    stamps: { submitted: "SUNULDU", approved: "ONAYLANDI", rejected: "REDDEDİLDİ" },
    supplier: "Tedarikçi",
    budget: "Bütçe",
    trail: "Belgenin izi",
    steps: {
      gate: "Kapıdan geçti",
      approval: "Onayda",
      posted: "Deftere işlendi",
      rejected: "Reddedildi",
    },
    done: "Geçti:",
    now: "Şimdi:",
    gone: "Bu link artık geçersiz; sayfayı kapatabilirsiniz.",
  },
  gone: {
    title: "Link geçersiz",
    what: "Link yenilenmiş, faturaya karar verilmiş ya da onay süresi dolmuş.",
    fix: "Son gelen e-postadaki linki deneyin; o da açılmazsa operatöre sorun.",
  },
  notFound: {
    title: "Link bulunamadı",
    what: "Link eksik ya da bozuk.",
    fix: "E-postadaki linki eksiksiz açın.",
  },
};
