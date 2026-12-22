/** The selected document: gate, in-place correction, history and the upload form. */
export const documents = {
  upload: {
    title: "Fatura yükle",
    department: "Departman",
    file: "Fatura dosyası",
    noFile: "Dosya seçilmedi",
    hint: "PDF ≤10 MB · PNG/JPEG ≤5 MB · e-Fatura XML ≤5 MB. Her sonuç kapıdan geçer.",
    drop: "ya da buraya bırakın",
    openExisting: "Mevcut belgeyi aç",
    pickFile: { what: "Dosya seçilmedi.", fix: "Yüklenecek faturayı seçin." },
    done: "Belge yüklendi; kapı sonucu seçili belgede.",
  },
  pane: {
    gate: "Kapı karşılaştırması",
    passedCount: (passed: number, total: number) => `${passed}/${total} kontrol geçti`,
    stop: (n: number) => `Kapı durdurur: ${n} kontrol tutmuyor.`,
    pass: "Kapı geçirir: bütün kontroller tutuyor.",
    doesNotHold: "Tutmuyor",
    holds: "Tutuyor",
    formula: "Formül",
    read: "okunan",
    computed: "hesaplanan",
    off: "fark",
    tolerance: "tolerans",
    invoiceNo: "fatura no",
    onFile: "kayıtlı",
    budget: "Bütçe ön kontrolü",
    net: "net",
    available: "kullanılabilir",
    budgetFormula: "net ≤ limit − bloke − defter",
    breakdown: (limit: string, reserved: string, ledger: string, available: string) =>
      `Limit ${limit} − bloke ${reserved} − defter ${ledger} = kullanılabilir ${available}`,
    ifSubmitted: (envelope: string) => `Sunulursa ${envelope} kullanılabiliri:`,
    left: "kalır.",
    becomes: "olur",
    noEnvelope: (envelope: string) =>
      `${envelope} için zarf yok. Finans limit belirlemeden sunulamaz.`,
    periodClosed: (envelope: string) =>
      `${envelope} dönemi kapatıldı. Bu döneme sunulamaz; doğru dönemle yeniden yükleyin.`,
    short: (envelope: string, amount: string) =>
      `${envelope} zarfında ${amount} eksik. Finans limiti artırmadan sunulamaz.`,
    history: "Geçmiş",
    info: "Belge bilgisi",
    file: "Dosya",
    fileKind: "Dosya türü",
    sha256: "SHA-256",
    department: "Departman",
    period: "Dönem",
    uploaded: "Yüklendi",
    noFields: "Belgenin alanları kaydedilmedi.",
    /** AC23D.3 (Q6): a PDF's UNSUPPORTED_CONTENT causes; the values arrive formatted. */
    unsupported: {
      CURRENCY: (v: string) => `Para birimi: ${v}`,
      VAT_RATE: (v: string) => `KDV oranı: ${v}`,
      WITHHOLDING: (v: string) => `Tevkifat oranı: ${v}`,
    },
    reading: "Henüz okunmadı. Kapı kontrolü okuma bitince çalışır.",
    corrected: "Elle düzeltildi",
    netGross: "net · brüt",
    noAmount: "tutar yok",
    noSelection: "Bu süzgeçte belge yok.",
    loadingDoc: "Belge yükleniyor…",
  },
  preview: {
    title: "Belge",
    openNewTab: "Yeni sekmede aç",
    cannotRender: "Tarayıcı bu PDF'i burada gösteremiyor.",
    imageAlt: (name: string) => `Fatura görüntüsü: ${name}`,
    missing:
      "Bu belgenin dosyası saklanmadı. Dosya saklama, bu sürümden önce yüklenen belgelerde yoktur; ayrıştırılan alanlar aşağıdadır.",
    /** ADR-0013 §7: no day count; the period is a setting (DISCARDED_RETENTION_DAYS). */
    purged:
      "Saklama süresi dolduğu için dosya kaldırıldı ya da kaldırılmak üzere. Aynı dosyayı yeniden yükleyebilirsiniz.",
  },
  /** Slice 15 (ADR-0010): an e-Fatura read from its UBL-TR XML, never rendered. */
  einvoice: {
    badge: "e-Fatura XML",
    scenario: (profile: string, type: string) => `${profile} · ${type}`,
    supplier: (name: string, taxId: string) => `Tedarikçi: ${name} (VKN/TCKN ${taxId})`,
    causes: "Karantina sebebi",
    cause: (cause: string, value: string) => `${cause}: ${value}`,
    locked: "XML kaydı düzeltilemez.",
    noPreview: "XML önizlemesi yok.",
    /** Slice 16: DUPLICATE_CONFLICT on an e-Fatura; its fields cannot be corrected (AC15.11). */
    duplicateNote:
      "Aynı fatura başka canlı bir belgede: VKN ve fatura no ya da e-Fatura ETTN'i aynı. Gerçek mükerrerse elden çıkarın; diğer belge elden çıkarıldıysa bu belgeyi de elden çıkarıp dosyayı yeniden yükleyin.",
    /** Slice 23D (Q6): no AI runs on the XML path, so these replace the general notes. */
    arithmeticNote:
      "Tedarikçinin rakamları tutmuyor. Belgeyi elden çıkarın ya da tedarikçiden düzeltilmiş fatura isteyin; burada yalnız departman değişir.",
    parseFailedNote:
      "Bu e-Fatura XML'inin alanları okunamadı. Düzeltilemez; elden çıkarıp tedarikçiden düzeltilmiş XML isteyin.",
    fixesTitle: "Departman değişikliği",
    download: "Ham XML'i indir",
    /** Slice 23 (ADR-0016 §4, §8, §11; PRODUCT SG4–SG6): the embedded signature. */
    signature: {
      label: "İmza",
      signer: "İmzalayan",
      signerId: "İmzalayan no",
      certSerial: "Sertifika no",
      causes: "İmza ayrıntı kodları",
      testRoot: "TEST KÖKÜ",
      valid: { PRODUCTION: "Geçerli · KamuSM", TEST: "Geçerli · TEST KÖKÜ" },
      validMark: "İmza geçerli · KamuSM",
      validNote: {
        PRODUCTION: "İmza geçerli: KamuSM köküne bağlı.",
        TEST: "İmza geçerli: TEST KÖKÜNE bağlı. Gerçek bir mali mühür değildir.",
      },
      notSupplier: "İmzalayan tedarikçi olmayabilir (özel entegratör mührü).",
      notSupplierShort: "İmzalayan tedarikçi olmayabilir.",
      noRevocation: "İptal durumu denetlenmedi.",
      discardOnly: "Düzeltilemez; yalnız elden çıkarılır.",
      state: {
        TAMPERED: "Kurcalanmış",
        WEAK_ALGORITHM: "Zayıf algoritma",
        STRUCTURE: "Profile uymuyor",
        UNTRUSTED: "Güvenilmeyen kök",
        MISSING: "İmza yok",
      },
      note: {
        TAMPERED: "İmzadan sonra belgenin içeriği değişmiş: özet ya da imza değeri tutmuyor.",
        WEAK_ALGORITHM:
          "İmza artık kabul edilmeyen bir algoritmayla (SHA-1) atılmış; bu, içeriğin değiştiği anlamına gelmez. Tedarikçiden SHA-256 ile imzalı yeni XML isteyin.",
        STRUCTURE:
          "İmza GİB profiline uymuyor (yapı, imza zamanı ya da ayrıştırma uyarısı). Tedarikçiden yeniden düzenlenmiş XML isteyin.",
        UNTRUSTED:
          "İmza sağlam, ama sertifika güvenilen KamuSM köklerine bağlanmıyor ya da imza anında geçerli değildi.",
        MISSING:
          "Bu XML imzasız. GİB'den geçen e-Fatura mali mühür ya da e-imzayla imzalıdır; aslını tedarikçiden isteyin.",
      },
    },
    /** AC16.4: fixed, only for TICARIFATURA. */
    ticari:
      "SpendGate'teki onay ya da ret GİB'e iletilmez. Ticari faturaya kabul ya da red yanıtı, faturanın alıcıya iletilmesinden itibaren 8 gün içinde entegratörden ya da GİB portalından ayrıca verilmelidir. SpendGate bu süreyi izlemez.",
    /** AC16.3 (E6): the stored fields, as text. */
    preview: {
      label: "e-Fatura alanları",
      supplier: "Tedarikçi",
      invoiceNo: "Fatura no",
      invoiceDate: "Fatura tarihi",
      ettn: "ETTN",
      net: "Net (bütçe esası)",
      vat: "KDV",
      gross: "Brüt",
      payable: "Ödenecek",
    },
  },
  sentences: {
    EXPIRED: "72 saat doldu, bloke çözüldü.",
    RESERVED: (envelope: string, amount: string, deadline: string) =>
      `${envelope} zarfından ${amount} bloke. Onay son ${deadline} (İstanbul).`,
    POSTED: (envelope: string) => `${envelope} defterine işlendi. Yalnız finans ters kayıt atar.`,
    REVERSED: "Ters kayıtla zarfa geri döndü.",
    REJECTED: "Onaycı reddetti. Bloke çözüldü, zarfa etkisi yok.",
    DISCARDED: "Zarfa etkisi yok.",
  },
  correction: {
    title: "Yerinde düzeltme",
    intro:
      "İşaretsiz değerleri AI okudu; sizin yazdığınız her değer “elle” işaretiyle durur. Yazdıkça kapı yeniden hesaplanır; Kaydet'e basana kadar belge değişmez.",
    other: "Diğer alanlar",
    moneyHint: "Örnek: 1.234,56",
    quantityHint: "Örnek: 1,5",
    taxIdHint: "10 haneli VKN veya 11 haneli TCKN.",
    dateHint: "gg.aa.yyyy, örnek: 15.11.2026",
    invalid: {
      what: "Bazı alanlar okunamadı.",
      fix: "İşaretli alanları düzeltin; o zamana kadar Kaydet kapalı kalır.",
    },
    handDirty: "elle, kaydedilmedi",
    handSaved: "elle düzeltildi",
    readAs: "AI okuması:",
    fixed: "sabit",
    lineNet: (n: number) => `satır ${n} net`,
    lineVat: (n: number) => `satır ${n} KDV`,
    sumNets: "satır netleri",
    sumVats: "satır KDV'leri",
    sumWithheld: "satır tevkifatları",
    onFile: "kayıtlı belge",
    duplicate: "Aynı VKN ve fatura no kayıtlı. Kaydedince kapı yeniden sınar.",
    saveHint: "Kaydetmek için bir alanı düzeltin.",
    stillQuarantined: (reason: string) =>
      `Kaydedildi. Kapı yine durdurdu: ${reason}. Tutmayan kontrol sağda.`,
    passed: "Kaydedildi. Kapıdan geçti; belge artık sunulabilir.",
    checks: {
      title: "Kapı kontrolü",
      columns: {
        check: "Kontrol",
        read: "Okunan",
        computed: "Hesaplanan",
        difference: "Fark",
        tolerance: "Tolerans",
        result: "Sonuç",
      },
      lineVat: (n: number) => `Satır ${n} KDV'si`,
      lineNet: (n: number) => `Satır ${n} net`,
      kurus: (n: number) => `${n} kuruş`,
      within: (n: number) => `±${n} kuruş`,
      exact: "tam eşit",
      nonNegative: "eksi olamaz",
      passed: "Geçti",
      failed: "Tutmuyor",
    },
  },
  fixes: { title: "AI okudu · elle düzeltilen" },
  sheet: {
    lines: "Kalemler",
    header: "Başlık tutarları",
    net: "Net",
    vat: "KDV",
    gross: "Brüt",
    discount: "Belge iskontosu",
    withheld: "Tevkifat",
    payable: "Ödenecek",
    supplierTaxId: "VKN/TCKN",
    invoiceNo: "Fatura no",
    invoiceDate: "Fatura tarihi",
  },
  audit: {
    change: (field: string, before: string, after: string) => `${field}: ${before} yerine ${after}`,
    reserved: (amount: string, period: string) => `${amount}, ${period} zarfında bloke`,
    reversed: (amount: string, reason: string) => `${amount}. Gerekçe: ${reason}`,
    approver: (email: string) => `Onaycı: ${email}`,
  },
};
