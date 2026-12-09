import type { TabKey } from "../../screens/desk/desk-model";

/** The operator desk: tabs, list rows, the one-time link band and the confirmation dialogs. */
export const desk = {
  listLabel: "Belge listesi",
  paneLabel: "Seçili belge",
  tabsLabel: "Süzgeç",
  tabs: {
    mine: "Sizde bekleyen",
    approval: "Onayda",
    reading: "Okunuyor",
    closed: "Kapanan",
    all: "Tümü",
  } satisfies Record<TabKey, string>,
  periods: { label: "Fatura dönemi", all: "Tüm dönemler" },
  listOf: (tab: string, n: number) => `${tab}, ${n} belge`,
  periodOf: (period: string, n: number) => `Dönem: ${period}, ${n} belge`,
  empty: "Bu süzgeçte belge yok. Yeni belgeyi Belge yükle ile ekleyin.",
  reasons: {
    reading: "Okuma sürüyor",
    parse: "Okunamadı · yeniden yükleyin",
    unsupported: "Desteklenmiyor · yalnız elden çıkarılır",
    check: (name: string, off: string, tolerance: string) =>
      `${name}: ${off} fark · tolerans ${tolerance}`,
    duplicate: (date: string) => `· ${date} tarihli belgede kayıtlı`,
    duplicateNoHolder: "· aynı anahtar başka belgede",
    invoiceNo: "fatura no",
    short: (amount: string) => `Sunulamaz: ${amount} eksik`,
    noEnvelope: "Sunulamaz: zarf yok",
    periodClosed: "Sunulamaz: dönem kapalı",
    after: (amount: string) => `sunulursa ${amount} kalır`,
    left: (hours: number, minutes: number) => `${hours} sa ${minutes} dk kaldı`,
    leftShort: (hours: number, minutes: number) => `${hours} sa ${minutes} dk`,
    toLedger: (amount: string) => `Deftere ${amount}`,
    reversal: (amount: string) => `Ters kayıt ${amount}`,
    released: "Bloke çözüldü",
    noEffect: "Zarfa etkisi yok",
  },
  head: {
    actions: "Belge eylemleri",
    position: (i: number, n: number) => `${i} / ${n}`,
    notCorrectable: "Bu belge düzeltilemez; yalnız elden çıkarılır.",
    notSubmittable: "Bu belge sunulacak durumda değil.",
    notDiscardable: "Bu belge elden çıkarılamaz.",
  },
  band: {
    title: "Onay linki hazır, yalnız bir kez gösterilir",
    linkLabel: "Onay linki",
    mustCopy: "Kopyalamadan kapatılamaz",
    copyFirst: "Önce linki kopyalayın. Kapatınca bir daha gösterilmez.",
    copied: "Link panoya kopyalandı. Artık kapatabilirsiniz.",
    copyFailed: "Link panoya kopyalanamadı; alanı seçip elle kopyalayın.",
    closed: "Link kapatıldı.",
  },
  submitDialog: {
    title: "Onaya sunulsun mu?",
    note: (envelope: string) =>
      `${envelope} zarfından bloke edilir. Onay linki yalnız bir kez gösterilir; onaycının 72 saati var.`,
    done: "Onaya sunuldu. Onay linki üstte; yalnız bir kez gösterilir.",
  },
  discardDialog: {
    title: "Belge elden çıkarılsın mı?",
    note: "Zarfa etkisi yok. Belge kapananlara taşınır ve bu işlem geri alınamaz.",
    done: "Belge elden çıkarıldı.",
  },
  nextJobNone: "Düzeltilecek belge kalmadı.",
  envelopeOf: (department: string, period: string) => `${department}, ${period}`,
};
