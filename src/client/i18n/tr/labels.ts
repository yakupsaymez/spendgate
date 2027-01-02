import type { ErrorCode } from "../../api-error";
import type {
  AuditEvent,
  CheckKind,
  DocumentStatus,
  PrecheckKind,
  QuarantineReason,
} from "../contract-types";

type Problem = { what: string; fix: string };

/** Labels keyed by contract enums: a new enum value without a label breaks `tsc`. */
export const labels = {
  status: {
    UPLOADED: "AI okuyor",
    EXTRACTED: "Kapıdan geçti",
    QUARANTINED: "Karantinada",
    RESERVED: "Onay bekliyor",
    POSTED: "Deftere işlendi",
    REJECTED: "Reddedildi",
    EXPIRED: "Onay süresi doldu",
    REVERSED: "Ters kayıt atıldı",
    DISCARDED: "Elden çıkarıldı",
  } satisfies Record<DocumentStatus, string>,
  reason: {
    PARSE_FAILED: {
      label: "Okunamadı",
      note: "AI bu belgeden alan okuyamadı. Düzeltilemez; elden çıkarıp okunaklı bir kopyasını yükleyin.",
    },
    SIGNATURE_INVALID: {
      label: "İmza doğrulanamadı",
      note: "e-Fatura'nın mali mühür imzası eksik, bozuk ya da güvenilen bir köke bağlanmıyor. Düzeltilemez; yalnız elden çıkarılır. İptal durumu denetlenmedi.",
    },
    UNSUPPORTED_CONTENT: {
      label: "Desteklenmeyen içerik",
      note: "Belgenin içeriği kabul kurallarına uymuyor. Düzeltilemez; yalnız elden çıkarılır.",
    },
    ARITHMETIC_MISMATCH: {
      label: "Aritmetik tutmuyor",
      note: "Düzeltilebilir: okunan tutarları faturayla karşılaştırıp düzeltin.",
    },
    DUPLICATE_CONFLICT: {
      label: "Mükerrer",
      note: "Aynı fatura başka canlı bir belgede: VKN ve fatura no ya da e-Fatura ETTN'i aynı. Gerçek mükerrerse elden çıkarın; AI yanlış okuduysa düzeltin.",
    },
  } satisfies Record<QuarantineReason, { label: string; note: string }>,
  checks: {
    lineNet: "net",
    lineVat: "KDV'si",
    discountCap: "Belge iskontosu ≤ satır netleri",
    netSum: "Satır netleri − belge iskontosu = başlık net",
    vatSum: "Satır KDV'leri toplamı = başlık KDV",
    withheldSum: "Satır tevkifatları toplamı = başlık tevkifat",
    headerGross: "Net + KDV = brüt",
    headerPayable: "Brüt − tevkifat = ödenecek",
  } satisfies Record<CheckKind, string>,
  formulas: {
    lineNet: "miktar × birim fiyat − iskonto ≥ 0",
    lineVat: "satır net × KDV oranı = satır KDV",
    discountCap: "belge iskontosu ≤ satır netleri toplamı",
    netSum: "satır netleri − belge iskontosu = başlık net",
    vatSum: "iskonto payı düşülmüş satır KDV'leri = başlık KDV",
    withheldSum: "satır KDV × tevkifat oranı toplamı = başlık tevkifat",
    headerGross: "net + KDV = brüt",
    headerPayable: "brüt − tevkifat = ödenecek",
  } satisfies Record<CheckKind, string>,
  precheck: {
    OK: "Bütçe yetiyor",
    SHORT: "Sunulamaz: bütçe yetmiyor",
    NO_ENVELOPE: "Sunulamaz: zarf yok",
    PERIOD_CLOSED: "Sunulamaz: dönem kapalı",
  } satisfies Record<PrecheckKind, string>,
  errors: {
    INVALID_CREDENTIALS: {
      what: "E-posta veya şifre eşleşmedi.",
      fix: "Bilgileri kontrol edip yeniden deneyin.",
    },
    UNAUTHENTICATED: { what: "Oturum sona erdi.", fix: "Yeniden giriş yapın." },
    FORBIDDEN: { what: "Bu işlem rolünüze kapalı.", fix: "İşlemi yetkili rolden isteyin." },
    NOT_FOUND: { what: "Kayıt bulunamadı.", fix: "Listeyi yenileyip yeniden seçin." },
    INVALID_TRANSITION: {
      what: "Belge bu durumda bu işleme izin vermiyor.",
      fix: "Sayfayı yenileyip güncel durumu kontrol edin.",
    },
    UNKNOWN_DEPARTMENT: {
      what: "Departman bulunamadı.",
      fix: "Listeden geçerli bir departman seçin.",
    },
    ENVELOPE_NOT_FOUND: {
      what: "Fatura ayı için zarf yok; belge masada kaldı.",
      fix: "Finans ekibinden bu ayın zarf limitini belirlemesini isteyin.",
    },
    INSUFFICIENT_BUDGET: {
      what: "Zarfta yeterli bütçe yok; belge masada kaldı.",
      fix: "Finans ekibinden limit artışı isteyin ya da bekleyen onayların sonuçlanmasını bekleyin.",
    },
    OPEN_RESERVATIONS_EXIST: {
      what: "Bu dönemde onay bekleyen bloke var.",
      fix: "Bekleyen belgeler onaylanana, reddedilene ya da süresi dolana kadar bekleyin.",
    },
    PERIOD_CLOSED: {
      what: "Bu dönem kapatıldı; sunma ve limit değişikliği yapılamaz.",
      fix: "Faturayı doğru dönemle yeniden yükleyin; yalnız ters kayıt açıktır.",
    },
    RATE_LIMITED: {
      what: "Kısa sürede çok fazla deneme yapıldı.",
      fix: "Birkaç dakika bekleyip yeniden deneyin.",
    },
    FORBIDDEN_ORIGIN: {
      what: "Bu istek başka bir siteden geldiği için engellendi.",
      fix: "Savak'ı kendi adresinden açıp yeniden deneyin.",
    },
    RESERVATION_EXPIRED: {
      what: "Onay süresi dolmuş; belge süresi doldu durumuna geçti.",
      fix: "Yeniden gönderim süreyi uzatmaz. Belgeyi yeniden onaya sunun.",
    },
    RECIPIENT_UNAVAILABLE: {
      what: "Bu onaycı için yenilenebilecek bir link yok.",
      fix: "Departmanın onaycı adreslerini Yönetim'de kontrol edin; diğer onaycının linki geçerlidir.",
    },
    RESEND_LIMIT_REACHED: {
      what: "Bu onaycıya en fazla 5 kez yeniden gönderilebilir.",
      fix: "Onaycıya ulaşıp adresi kontrol edin; link süresi dolunca belgeyi yeniden sunun.",
    },
    BACKUP_SAME_AS_PRIMARY: {
      what: "Yedek onaycı, asıl onaycıyla aynı adres olamaz.",
      fix: "Yedek onaycı için başka bir kişinin e-postasını girin ya da alanı boş bırakın.",
    },
    PERIOD_NOT_ENDED: {
      what: "Bu dönem henüz bitmedi; yalnız geçmiş ay kapatılabilir.",
      fix: "Ay bittikten sonra (İstanbul saatiyle) yeniden deneyin.",
    },
    LIMIT_BELOW_COMMITTED: {
      what: "Limit, bloke ve deftere işlenmiş tutarın altına inemez.",
      fix: "Kullanım toplamına eşit ya da daha yüksek bir limit girin.",
    },
    REASON_REQUIRED: { what: "Ters kayıt gerekçesiz atılamaz.", fix: "Gerekçe alanını doldurun." },
    TOKEN_GONE: {
      what: "Bu link artık geçerli değil: karar verilmiş ya da süresi dolmuş.",
      fix: "Yeni onay gerekiyorsa operatörden belgeyi yeniden onaya sunmasını isteyin.",
    },
    EMAIL_ALREADY_EXISTS: {
      what: "Bu e-posta zaten kayıtlı.",
      fix: "Başka bir e-posta girin.",
    },
    DEPARTMENT_ALREADY_EXISTS: {
      what: "Bu adda bir departman var.",
      fix: "Başka bir ad girin.",
    },
    DEPARTMENT_ARCHIVED: {
      what: "Departman arşivli.",
      fix: "Aktif bir departman seçin; donmuş belgede elden çıkarıp yeniden yükleyin.",
    },
    DEPARTMENT_CHANGED: {
      what: "Kaydedilmedi; departman bu arada değişmiş.",
      fix: "Formu kapatıp yeniden açın.",
    },
    LAST_FINANCE_ADMIN: {
      what: "Son aktif Finans hesabı pasife alınamaz.",
      fix: "Önce başka bir Finans hesabı açın.",
    },
    USER_DISABLED: { what: "Hesap pasif.", fix: "Listeyi yenileyin." },
    USER_ACTIVE: { what: "Hesap zaten aktif.", fix: "Listeyi yenileyin." },
    DEPARTMENT_ACTIVE: { what: "Departman zaten aktif.", fix: "Listeyi yenileyin." },
    FILE_PURGED: {
      what: "Saklama süresi dolduğu için dosya kaldırıldı ya da kaldırılmak üzere.",
      fix: "Aynı dosyayı yeniden yükleyebilirsiniz.",
    },
    FILE_TOO_LARGE: {
      what: "Dosya çok büyük.",
      fix: "PDF en çok 10 MB, PNG/JPEG ve e-Fatura XML en çok 5 MB olabilir.",
    },
    UNSUPPORTED_FILE_TYPE: {
      what: "Dosya PDF, PNG, JPEG ya da UBL-TR e-Fatura XML'i değil.",
      fix: "Uzantı değil içerik denetlenir; faturanın asıl dosyasını seçin.",
    },
    FIELDS_LOCKED: {
      what: "e-Fatura'nın alanları XML'den gelir, düzeltilemez.",
      fix: "Yalnız departman değişebilir; aksi halde belgeyi iptal edin.",
    },
    DUPLICATE_FILE: {
      what: "Bu dosya zaten sistemde, işlemdeki bir belgede.",
      fix: "Aynı faturayı yeniden yüklemeyin; mevcut belgeyi açın.",
    },
    VALIDATION_FAILED: {
      what: "Gönderilen değerler kabul edilmedi.",
      fix: "İşaretli alanları kontrol edip yeniden gönderin.",
    },
    NETWORK: { what: "Sunucuya ulaşılamadı.", fix: "Bağlantıyı kontrol edip yeniden deneyin." },
    UNEXPECTED: {
      what: "Beklenmeyen bir sunucu yanıtı alındı.",
      fix: "Sayfayı yenileyip yeniden deneyin; sürerse sistem yöneticisine bildirin.",
    },
  } satisfies Record<ErrorCode, Problem>,
  events: {
    EXTRACTED: "Kapıdan geçti",
    QUARANTINED: "Karantinaya alındı",
    FIELD_CORRECTED: "Alan düzeltildi",
    DISCARDED: "Elden çıkarıldı",
    SUBMITTED: "Onaya sunuldu",
    APPROVED: "Onaylandı",
    REJECTED: "Reddedildi",
    EXPIRED: "Onay süresi doldu",
    REVERSED: "Ters kayıt atıldı",
    APPROVAL_RESENT: "Onay linki yeniden gönderildi",
    FILE_PURGE_MARKED: "Saklama süresi doldu; dosya silinmek üzere işaretlendi",
  } satisfies Record<AuditEvent, string>,
  actors: { SYSTEM: "Sistem", OPERATOR: "Operatör", FINANCE: "Finans", APPROVER: "Onaycı" },
  fields: {
    departmentId: "Departman",
    supplierTaxId: "VKN/TCKN",
    invoiceNo: "Fatura no",
    invoiceDate: "Fatura tarihi",
    netMinor: "Başlık net",
    vatMinor: "Başlık KDV",
    grossMinor: "Başlık brüt",
    documentDiscountMinor: "Belge iskontosu",
    withheldVatMinor: "Tevkif edilen KDV",
    payableMinor: "Ödenecek tutar",
    line: (n: number, column: string) => `Satır ${n}, ${column}`,
  },
  lineColumns: {
    description: "Açıklama",
    quantityMilli: "Miktar",
    unitPriceMinor: "Birim fiyat",
    discountMinor: "İskonto",
    vatRate: "KDV oranı",
    withholdingTenths: "Tevkifat",
    netMinor: "Net",
    vatMinor: "KDV",
  },
};
