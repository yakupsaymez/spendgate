/** APPROVER page: no account, the link is the credential; roles only, never names or e-mail. */
export const approval = {
  title: "Fatura onayı",
  awaiting: (department: string) => `Onay bekliyor · ${department} departmanı`,
  deadline: "Son karar",
  istanbul: "İstanbul",
  remaining: (hours: number, minutes: number) => `${hours} sa ${minutes} dk kaldı`,
  deadlinePassed: "süre doldu",
  passed: "Kapıdan geçti",
  correctedBadge: (count: number) => `Elle düzeltildi: ${count} alan`,
  correctedNoHistory: "Elle düzeltildi",
  blocked: (amount: string) => `Bütçeden bloke edildi: ${amount} (KDV hariç net)`,
  net: "net",
  decision: "Karar",
  history: "Düzeltme geçmişi",
  historyColumns: { field: "Alan", before: "Eski", after: "Yeni", actor: "Kim", at: "Ne zaman" },
  info: "Belge bilgisi",
  approveDialog: {
    title: "Fatura onaylansın mı?",
    note: (amount: string) => `Onaylarsanız ${amount} deftere işlenir. İlk karar kesindir.`,
  },
  rejectDialog: {
    title: "Fatura reddedilsin mi?",
    note: "Reddederseniz bütçe blokesi kaldırılır. İlk karar kesindir.",
  },
  approved: (amount: string) => `Onaylandı. ${amount} deftere işlendi.`,
  rejected: "Reddedildi. Bütçe blokesi kaldırıldı.",
  receipt: {
    title: "Karar kaydedildi",
    at: "Karar zamanı",
    gone: "Bu link artık geçersiz; sayfayı kapatabilirsiniz.",
  },
  gone: { title: "Link geçersiz" },
  notFound: {
    title: "Link bulunamadı",
    what: "Onay linki bulunamadı.",
    fix: "Linki e-postadaki haliyle eksiksiz açın.",
  },
};
