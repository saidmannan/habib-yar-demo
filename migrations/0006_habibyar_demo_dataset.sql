-- MAHYA isolated demonstration dataset for Habibyar's public service profile.
-- ONLY the dedicated habib-yar-org-test D1 database is allowed to receive this migration.
-- Every operational row below is fictional demonstration data, not hospital operational data.
-- Patient and clinical records are intentionally NOT seeded here: they must be created
-- through the encrypted reception workflow using the preview encryption secret.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS hospital_service_catalog (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  group_name TEXT NOT NULL,
  description TEXT,
  source_url TEXT,
  source_kind TEXT NOT NULL DEFAULT 'public_website' CHECK(source_kind IN ('public_website','demo_assumption')),
  active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
  UNIQUE(organization_id, code)
);
CREATE INDEX IF NOT EXISTS hospital_service_catalog_org_group
  ON hospital_service_catalog(organization_id, group_name, active, name);

INSERT OR IGNORE INTO hospital_service_catalog
(id,organization_id,code,name,group_name,description,source_url,source_kind,active) VALUES
('hy-svc-kidney-transplant','habib-yar','kidney-transplant','پیوند کلیه','فوق‌تخصصی','خدمات تشخیصی، درمانی و مراقبت پیش و پس از پیوند کلیه.','https://habibyarhospital.com/departments/','public_website',1),
('hy-svc-general-surgery','habib-yar','general-surgery','جراحی عمومی','فوق‌تخصصی','خدمات جراحی عمومی.','https://habibyarhospital.com/departments/','public_website',1),
('hy-svc-thoracic-surgery','habib-yar','thoracic-surgery','جراحی صدری','فوق‌تخصصی','تشخیص و درمان بیماری‌های قفسه سینه.','https://habibyarhospital.com/departments/','public_website',1),
('hy-svc-nephrology','habib-yar','nephrology','نفرولوژی','فوق‌تخصصی','تشخیص و مراقبت بیماری‌های کلیوی.','https://habibyarhospital.com/departments/','public_website',1),
('hy-svc-orthopedics','habib-yar','orthopedics','اورتوپیدی','فوق‌تخصصی','خدمات استخوان، مفاصل و سیستم حرکتی.','https://habibyarhospital.com/departments/','public_website',1),
('hy-svc-cardiology-cathlab','habib-yar','cardiology-cathlab','قلب و عروق (کت‌لب)','فوق‌تخصصی','خدمات قلب و عروق، آنجیوگرافی و آنجیوپلاستی.','https://habibyarhospital.com/departments/','public_website',1),
('hy-svc-oncology','habib-yar','oncology','انکولوژی و شیمی‌درمانی','فوق‌تخصصی','تشخیص، شیمی‌درمانی و مراقبت حمایوی سرطان.','https://habibyarhospital.com/departments/','public_website',1),
('hy-svc-pathology','habib-yar','pathology','پتالوژی','فوق‌تخصصی','بررسی نمونه‌های بافتی و سلولی.','https://habibyarhospital.com/departments/','public_website',1),
('hy-svc-ophthalmology','habib-yar','ophthalmology','چشم','فوق‌تخصصی','معاینه، تشخیص و درمان بیماری‌های چشم.','https://habibyarhospital.com/departments/','public_website',1),
('hy-svc-open-heart','habib-yar','open-heart-surgery','جراحی قلب باز','فوق‌تخصصی','جراحی و مراقبت‌های تخصصی قلب.','https://habibyarhospital.com/departments/','public_website',1),
('hy-svc-stomatology','habib-yar','stomatology-maxillofacial','استوماتولوژی و جراحی فک و صورت','فوق‌تخصصی','خدمات دندان‌پزشکی و جراحی فک و صورت.','https://habibyarhospital.com/departments/','public_website',1),
('hy-svc-neuro-spine','habib-yar','brain-nerve-spine','جراحی مغز، اعصاب و ستون فقرات','فوق‌تخصصی','تشخیص و درمان بیماری‌ها و آسیب‌های مغز، اعصاب و ستون فقرات.','https://habibyarhospital.com/departments/','public_website',1),
('hy-svc-ent','habib-yar','ent','گوش، گلو و بینی','فوق‌تخصصی','تشخیص و درمان بیماری‌های گوش، گلو و بینی.','https://habibyarhospital.com/departments/','public_website',1),
('hy-svc-plastic-burns','habib-yar','plastic-burns','جراحی سوختگی و پلاستیک','فوق‌تخصصی','خدمات ترمیمی، سوختگی و جراحی پلاستیک.','https://habibyarhospital.com/departments/','public_website',1),
('hy-svc-mental-health','habib-yar','mental-health','صحت روان','تخصصی','ارزیابی، مشاوره، تداوی و حمایت روانی.','https://habibyarhospital.com/departments/','public_website',1),
('hy-svc-internal-medicine','habib-yar','internal-medicine','داخله عمومی','تخصصی','تشخیص و مدیریت بیماری‌های داخلی.','https://habibyarhospital.com/departments/','public_website',1),
('hy-svc-obgyn','habib-yar','obstetrics-gynecology','نسایی و ولادی','تخصصی','مراقبت مادران، بارداری و صحت زنان.','https://habibyarhospital.com/departments/','public_website',1),
('hy-svc-nicu','habib-yar','nicu','مراقبت‌های ویژه اطفال و نوزادان (NICU)','تخصصی','مراقبت‌های ویژه اطفال و نوزادان.','https://habibyarhospital.com/departments/','public_website',1),
('hy-svc-endoscopy','habib-yar','endoscopy','اندوسکوپی','سایر خدمات','بررسی و پروسیجرهای تخصصی دستگاه گوارش.','https://habibyarhospital.com/departments/','public_website',1),
('hy-svc-physiotherapy','habib-yar','physiotherapy','فیزیوتراپی','سایر خدمات','توان‌بخشی و بهبود حرکت و عملکرد جسمی.','https://habibyarhospital.com/departments/','public_website',1),
('hy-svc-icu','habib-yar','icu','مراقبت‌های ویژه (ICU)','سایر خدمات','مراقبت از مریضان بدحال و نیازمند مراقبت حیاتی.','https://habibyarhospital.com/departments/','public_website',1),
('hy-svc-hemodialysis','habib-yar','hemodialysis','همودیالیز','سایر خدمات','خدمات دیالیز و مراقبت بیماری‌های کلیوی.','https://habibyarhospital.com/departments/','public_website',1),
('hy-svc-radiology','habib-yar','radiology','رادیولوژی','سایر خدمات','تصویربرداری؛ وب‌سایت CT اسکن ۱۲۸ اسلایس، MRI و X-ray را ذکر می‌کند.','https://habibyarhospital.com/departments/','public_website',1),
('hy-svc-nutrition','habib-yar','nutrition','تغذیه','سایر خدمات','ارزیابی تغذیه، مشاوره و تنظیم رژیم.','https://habibyarhospital.com/departments/','public_website',1),
('hy-svc-emergency','habib-yar','general-emergency','عاجل عمومی','سایر خدمات','رسیدگی عاجل و خدمات شبانه‌روزی.','https://habibyarhospital.com/departments/','public_website',1),
('hy-svc-ultrasound','habib-yar','ultrasound','سونوگرافی','سایر خدمات','خدمات تصویربرداری سونوگرافی.','https://habibyarhospital.com/departments/','public_website',1),
('hy-svc-laboratory','habib-yar','laboratory','لابراتوار','سایر خدمات','آزمایش‌های طبی و خدمات لابراتواری.','https://habibyarhospital.com/departments/','public_website',1);

-- Small, clearly fictional operational sample. These are not real hospital schedules,
-- stock levels, bed occupancy, financial figures, staff or prices.
INSERT OR IGNORE INTO doctor_schedules
(id,organization_id,doctor_name,specialty,weekday,start_time,end_time,location,active,created_by,created_at)
VALUES
('demo-doc-schedule-001','habib-yar','داکتر آزمایشی قلب','قلب و عروق (نمونه)',1,'09:00','12:00','کلینیک آزمایشی A',1,NULL,CAST(strftime('%s','now') AS INTEGER)*1000),
('demo-doc-schedule-002','habib-yar','داکتر آزمایشی داخله','داخله عمومی (نمونه)',2,'13:00','16:00','کلینیک آزمایشی B',1,NULL,CAST(strftime('%s','now') AS INTEGER)*1000),
('demo-doc-schedule-003','habib-yar','داکتر آزمایشی اطفال','اطفال (نمونه)',3,'09:00','11:00','کلینیک آزمایشی C',1,NULL,CAST(strftime('%s','now') AS INTEGER)*1000);

INSERT OR IGNORE INTO ward_beds
(id,organization_id,ward_name,room_number,bed_number,bed_type,status,notes,created_by,created_at,updated_at)
VALUES
('demo-bed-001','habib-yar','بخش عمومی آزمایشی','A-01','01','عمومی','vacant','داده ساختگی برای نمایش محیا',NULL,CAST(strftime('%s','now') AS INTEGER)*1000,CAST(strftime('%s','now') AS INTEGER)*1000),
('demo-bed-002','habib-yar','بخش عمومی آزمایشی','A-01','02','عمومی','occupied','اشغال‌شدن نمایشی؛ به هیچ مریض واقعی وصل نیست',NULL,CAST(strftime('%s','now') AS INTEGER)*1000,CAST(strftime('%s','now') AS INTEGER)*1000),
('demo-bed-003','habib-yar','مراقبت ویژه آزمایشی','ICU-01','01','ICU','vacant','داده ساختگی برای نمایش محیا',NULL,CAST(strftime('%s','now') AS INTEGER)*1000,CAST(strftime('%s','now') AS INTEGER)*1000),
('demo-bed-004','habib-yar','مراقبت ویژه آزمایشی','ICU-01','02','ICU','maintenance','بستر آزمایشی در حالت ترمیم',NULL,CAST(strftime('%s','now') AS INTEGER)*1000,CAST(strftime('%s','now') AS INTEGER)*1000),
('demo-bed-005','habib-yar','بخش اطفال آزمایشی','P-01','01','اطفال','vacant','داده ساختگی برای نمایش محیا',NULL,CAST(strftime('%s','now') AS INTEGER)*1000,CAST(strftime('%s','now') AS INTEGER)*1000),
('demo-bed-006','habib-yar','بخش اطفال آزمایشی','P-01','02','اطفال','vacant','داده ساختگی برای نمایش محیا',NULL,CAST(strftime('%s','now') AS INTEGER)*1000,CAST(strftime('%s','now') AS INTEGER)*1000);

INSERT OR IGNORE INTO pharmacy_items
(id,organization_id,department_id,name,form,unit,batch_number,expiry_date,quantity,min_quantity,active,created_by,created_at,updated_at)
VALUES
('demo-pharm-001','habib-yar','habib-yar:pharmacy','پاراستامول ۵۰۰ (نمونه)','تابلیت','بسته','DEMO-PAR-01','2028-12-31',120,30,1,NULL,CAST(strftime('%s','now') AS INTEGER)*1000,CAST(strftime('%s','now') AS INTEGER)*1000),
('demo-pharm-002','habib-yar','habib-yar:pharmacy','سیروم نورمال سالین ۰.۹٪ (نمونه)','مایع','بوتل','DEMO-NS-01','2028-12-31',45,15,1,NULL,CAST(strftime('%s','now') AS INTEGER)*1000,CAST(strftime('%s','now') AS INTEGER)*1000),
('demo-pharm-003','habib-yar','habib-yar:pharmacy','دستکش معاینه (نمونه)','مصرفی','بسته','DEMO-GL-01','2029-06-30',18,20,1,NULL,CAST(strftime('%s','now') AS INTEGER)*1000,CAST(strftime('%s','now') AS INTEGER)*1000);

INSERT OR IGNORE INTO pharmacy_movements
(id,organization_id,item_id,movement_type,quantity,note,actor_user_id,created_at)
VALUES
('demo-pharm-move-001','habib-yar','demo-pharm-001','opening',120,'موجودی افتتاحیه ساختگی',NULL,CAST(strftime('%s','now') AS INTEGER)*1000),
('demo-pharm-move-002','habib-yar','demo-pharm-002','opening',45,'موجودی افتتاحیه ساختگی',NULL,CAST(strftime('%s','now') AS INTEGER)*1000),
('demo-pharm-move-003','habib-yar','demo-pharm-003','opening',18,'موجودی افتتاحیه ساختگی',NULL,CAST(strftime('%s','now') AS INTEGER)*1000);

INSERT OR IGNORE INTO inventory_items
(id,organization_id,department_id,sku,name,unit,quantity,min_quantity,active,created_by,created_at,updated_at)
VALUES
('demo-stock-001','habib-yar','habib-yar:logistics','DEMO-GLOVE','دستکش طبی (نمونه)','بسته',80,20,1,NULL,CAST(strftime('%s','now') AS INTEGER)*1000,CAST(strftime('%s','now') AS INTEGER)*1000),
('demo-stock-002','habib-yar','habib-yar:logistics','DEMO-SYRINGE','سرنج ۵ سی‌سی (نمونه)','عدد',250,50,1,NULL,CAST(strftime('%s','now') AS INTEGER)*1000,CAST(strftime('%s','now') AS INTEGER)*1000),
('demo-stock-003','habib-yar','habib-yar:logistics','DEMO-REAGENT','مواد آزمایشی لابراتوار (نمونه)','بسته',12,5,1,NULL,CAST(strftime('%s','now') AS INTEGER)*1000,CAST(strftime('%s','now') AS INTEGER)*1000);

INSERT OR IGNORE INTO inventory_movements
(id,organization_id,item_id,movement_type,quantity,note,actor_user_id,created_at)
VALUES
('demo-stock-move-001','habib-yar','demo-stock-001','opening',80,'موجودی افتتاحیه ساختگی',NULL,CAST(strftime('%s','now') AS INTEGER)*1000),
('demo-stock-move-002','habib-yar','demo-stock-002','opening',250,'موجودی افتتاحیه ساختگی',NULL,CAST(strftime('%s','now') AS INTEGER)*1000),
('demo-stock-move-003','habib-yar','demo-stock-003','opening',12,'موجودی افتتاحیه ساختگی',NULL,CAST(strftime('%s','now') AS INTEGER)*1000);

INSERT OR IGNORE INTO finance_accounts
(id,organization_id,name,currency,active,created_by,created_at)
VALUES
('demo-finance-cash-afn','habib-yar','صندوق آزمایشی','AFN',1,NULL,CAST(strftime('%s','now') AS INTEGER)*1000),
('demo-finance-bank-usd','habib-yar','حساب بانکی آزمایشی','USD',1,NULL,CAST(strftime('%s','now') AS INTEGER)*1000);

INSERT OR IGNORE INTO finance_entries
(id,organization_id,account_id,entry_type,category,amount_minor,currency,reference,description,created_by,created_at)
VALUES
('demo-finance-entry-001','habib-yar','demo-finance-cash-afn','income','درآمد آزمایشی',125000,'AFN','DEMO-INC-001','عواید ساختگی برای نمایش',NULL,CAST(strftime('%s','now') AS INTEGER)*1000),
('demo-finance-entry-002','habib-yar','demo-finance-cash-afn','expense','مصارف آزمایشی',25000,'AFN','DEMO-EXP-001','مصرف ساختگی برای نمایش',NULL,CAST(strftime('%s','now') AS INTEGER)*1000);

INSERT OR IGNORE INTO organization_operation_records
(id,organization_id,module_code,title,details,status,metadata_json,created_by,updated_by,created_at,updated_at)
VALUES
('demo-ops-001','habib-yar','general_services','بررسی جنراتور (نمونه)','وظیفه آزمایشی برای نمایش پیگیری خدمات عمومی.','in_progress','{"demo":true}',NULL,NULL,CAST(strftime('%s','now') AS INTEGER)*1000,CAST(strftime('%s','now') AS INTEGER)*1000),
('demo-ops-002','habib-yar','equipment','سرویس دستگاه تصویربرداری (نمونه)','یادداشت ساختگی؛ برنامه واقعی دستگاه نیست.','pending','{"demo":true}',NULL,NULL,CAST(strftime('%s','now') AS INTEGER)*1000,CAST(strftime('%s','now') AS INTEGER)*1000),
('demo-ops-003','habib-yar','logistics','درخواست انتقال اقلام (نمونه)','درخواست آزمایشی برای نمایش گردش کار گدام.','pending','{"demo":true}',NULL,NULL,CAST(strftime('%s','now') AS INTEGER)*1000,CAST(strftime('%s','now') AS INTEGER)*1000);

INSERT INTO audit_logs (organization_id,actor_user_id,action,target_type,target_id,details_json,created_at)
SELECT 'habib-yar',NULL,'demo_dataset_seeded','demo_dataset','habibyar-public-profile',
       '{"source":"public website plus fictional operational rows","migration":"0006"}',
       CAST(strftime('%s','now') AS INTEGER)*1000
WHERE NOT EXISTS (
  SELECT 1 FROM audit_logs
  WHERE organization_id='habib-yar' AND action='demo_dataset_seeded'
    AND target_id='habibyar-public-profile'
);
