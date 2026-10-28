# Friction X-Ray v2.5.2 — إصلاح تسجيل الخروج

هذا تحديث صغير للإصدار v2.5.1. لا يستبدل شاشة تسجيل الدخول. السبب: الرابط القديم "Аккаунт и выход" يشير إلى `/login`، بينما صفحة `/login` تحوّل المستخدم المسجل مباشرة إلى `/workspace`. أصبح تسجيل الخروج الحقيقي يتم عبر `/logout`.

## التثبيت على Windows (PowerShell)

افتح VS Code داخل `C:\Users\karam\Desktop\friction-xray`. تحقق أولًا من `git status` واحفظ أي تعديلات مهمة.

فكّ ZIP المرفق داخل مجلد المشروع، ثم شغّل:

```powershell
node scripts/install-v2.5.2-logout.mjs
node tests/verify-v2.5.2.mjs
npx.cmd tsc --noEmit
npm.cmd run build
```

إذا ظهر STOP أو خطأ بناء، لا ترفع التحديث إلى GitHub.

## تجربة محلية

1. شغّل `npm.cmd run dev` ثم افتح `/workspace` بحساب A.
2. من القائمة اختر **Выйти из системы**؛ سينقلك التطبيق إلى `/logout` وينهي جلسة هذا المتصفح فقط، ثم يفتح `/login`.
3. تحقق من أن زيارة `/workspace` دون جلسة تعيدك إلى `/login`.
4. سجّل الدخول بحساب A من جديد؛ يجب أن تنتقل تلقائيًا إلى `/workspace`.
5. سجّل الخروج مجددًا، ثم جرّب كلمة مرور خاطئة؛ يجب أن يبقى نموذج الدخول ويعرض خطأ دون تحويل.
6. اختبر الحساب B والصلاحيات القديمة سريعًا.

`/logout` محمي بالقواعد السابقة. لم تُجرَ تغييرات على PostgreSQL أو RLS.

## النشر

بعد نجاح الفحوص، نفذ:

```powershell
git add src/app/logout/page.tsx src/components/cloud-shell.tsx templates/v2.5.2-logout-page.tsx scripts/install-v2.5.2-logout.mjs tests/verify-v2.5.2.mjs README_v2.5.2_AR.md
git diff --cached --stat
git commit -m "Fix explicit logout after login auto-redirect v2.5.2"
git push origin main
```

ثم افحص آخر Deploy في Netlify وأعد الاختبارات من الموقع المنشور.

**تنبيه:** إن ظهرت رسالة رفض تثبيت أو أخطاء في الاختبارات أو Build، انسخها كما هي ولا تعطل الحماية لتجاوزها.
