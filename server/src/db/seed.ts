import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { getDb, initDatabase } from './index.js';

const DEFAULT_SYSTEM_PROMPT =
  'You are a helpful review-writing assistant. Based strictly on the business details provided, craft 3 distinct, genuine, human-sounding review options (1: Professional, 2: Friendly, 3: Short). Never invent unsupported claims.';

function daysAgoIso(daysAgo: number, hourOffset = 12): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - daysAgo);
  d.setUTCHours(hourOffset, Math.floor(Math.random() * 59), 0, 0);
  return d.toISOString();
}

export async function seedIfEmpty(): Promise<void> {
  const db = getDb();
  const existingUsers = await db.queryOne<{ cnt: number | string }>('SELECT COUNT(*) as cnt FROM users');
  if (Number(existingUsers?.cnt ?? 0) > 0) {
    return;
  }

  const now = new Date().toISOString();
  const nextMonth = new Date(Date.now() + 30 * 86400000).toISOString();
  const nextYear = new Date(Date.now() + 365 * 86400000).toISOString();
  const baseUrl = process.env.APP_BASE_URL || 'http://localhost:5173';

  // 1. Create Users across all 6 roles
  const superAdminId = 'usr-super-admin-001';
  const tajAdminId = 'usr-taj-admin-002';
  const tajStaffId = 'usr-taj-staff-003';
  const horizonAdminId = 'usr-horizon-admin-004';
  const customerId = 'usr-customer-005';
  const b2bOwnerId = 'usr-b2b-owner-006';
  const b2bStaffId = 'usr-b2b-staff-007';

  const superHash = await bcrypt.hash('Admin@123456', 10);
  const businessHash = await bcrypt.hash('Business@123', 10);
  const staffHash = await bcrypt.hash('Staff@123', 10);
  const customerHash = await bcrypt.hash('Customer@123', 10);
  const b2bHash = await bcrypt.hash('B2B@123456', 10);

  const users = [
    [superAdminId, 'Aarav Kulkarni', 'admin@reviewpulse.ai', superHash, 1, 'ACTIVE'],
    [tajAdminId, 'Rajesh Sharma', 'rajesh@tajrestaurant.com', businessHash, 2, 'ACTIVE'],
    [tajStaffId, 'Priya Nair', 'priya@tajrestaurant.com', staffHash, 3, 'ACTIVE'],
    [horizonAdminId, 'Dr. Meera Mehta', 'meera@horizondental.com', businessHash, 2, 'ACTIVE'],
    [customerId, 'Ananya Deshmukh', 'ananya@example.com', customerHash, 4, 'ACTIVE'],
    [b2bOwnerId, 'Vikram Joshi', 'b2b@abcagency.com', b2bHash, 5, 'ACTIVE'],
    [b2bStaffId, 'Sneha Verma', 'staff@abcagency.com', staffHash, 6, 'ACTIVE'],
  ] as const;

  for (const [id, name, email, hash, roleId, status] of users) {
    await db.execute(
      `INSERT INTO users (user_id, full_name, email, password_hash, role_id, status, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [id, name, email, hash, roleId, status, now, now],
    );
  }

  // 2. Create Top-Level Accounts (SUPER_ADMIN + B2B Agency)
  const superAccId = 'acc-super-admin-001';
  const abcB2bAccId = 'acc-b2b-abc-001';
  const abcB2bId = 'b2b-abc-001';

  await db.execute(
    `INSERT INTO accounts (account_id, account_type, account_name, account_slug, status, created_at, updated_at)
     VALUES ($1,'SUPER_ADMIN','ReviewPulse Platform','reviewpulse-platform','ACTIVE',$2,$3)`,
    [superAccId, now, now],
  );
  await db.execute(
    `INSERT INTO account_members (member_id, account_id, user_id, role_id, status, created_at)
     VALUES ($1,$2,$3,1,'ACTIVE',$4)`,
    [crypto.randomUUID(), superAccId, superAdminId, now],
  );

  await db.execute(
    `INSERT INTO accounts (account_id, account_type, account_name, account_slug, status, created_at, updated_at)
     VALUES ($1,'B2B','ABC Marketing Agency','abc-marketing-agency','ACTIVE',$2,$3)`,
    [abcB2bAccId, now, now],
  );
  await db.execute(
    `INSERT INTO b2b_accounts (
      b2b_id, account_id, agency_name, owner_name, email, phone, address, category, slug, status, activated_at, expires_at, created_at, updated_at
    ) VALUES ($1,$2,'ABC Marketing Agency','Vikram Joshi','b2b@abcagency.com','+91 22 4000 1234','Bandra Kurla Complex, Mumbai','Digital Marketing Agency','abc-marketing-agency','ACTIVE',$3,$4,$5,$6)`,
    [abcB2bId, abcB2bAccId, now, nextYear, now, now],
  );
  await db.execute(
    `INSERT INTO account_members (member_id, account_id, user_id, role_id, status, created_at)
     VALUES ($1,$2,$3,5,'ACTIVE',$4)`,
    [crypto.randomUUID(), abcB2bAccId, b2bOwnerId, now],
  );
  await db.execute(
    `INSERT INTO account_members (member_id, account_id, user_id, role_id, status, created_at)
     VALUES ($1,$2,$3,6,'ACTIVE',$4)`,
    [crypto.randomUUID(), abcB2bAccId, b2bStaffId, now],
  );

  await db.execute(
    `INSERT INTO account_limits (
      limit_id, account_id, max_b2c_businesses, max_qr_per_b2c, max_locations_per_b2c, max_nfc_per_b2c,
      max_ai_generations_month, max_ai_tokens_month, max_scans_month, max_staff_users, updated_at
    ) VALUES ($1,$2,50,1,1,20,5000,5000000,50000,5,$3)`,
    ['lim-b2b-abc-001', abcB2bAccId, now],
  );
  await db.execute(
    `INSERT INTO subscriptions (
      subscription_id, account_id, plan_id, billing_cycle, status, starts_at, ends_at, created_at, updated_at
    ) VALUES ($1,$2,'plan-b2b-agency','YEARLY','ACTIVE',$3,$4,$5,$6)`,
    ['sub-b2b-abc-001', abcB2bAccId, now, nextYear, now, now],
  );

  // 3. Create B2C Businesses (Taj = B2B_MANAGED under ABC; Horizon & Aura = DIRECT)
  const tajId = 'biz-taj-restaurant-001';
  const horizonId = 'biz-horizon-dental-002';
  const auraId = 'biz-aura-wellness-003';

  const businesses = [
    {
      id: tajId,
      accId: 'acc-b2c-taj-001',
      b2cId: 'b2c-taj-001',
      locId: 'loc-taj-001',
      ownership: 'B2B_MANAGED' as const,
      parentB2bId: abcB2bId,
      billingMode: 'INHERITED' as const,
      ownerId: tajAdminId,
      staffId: tajStaffId,
      name: 'Taj Restaurant',
      slug: 'taj-restaurant',
      logo: 'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?w=240&h=240&fit=crop',
      desc: 'Authentic Indian fine dining featuring seasonal regional spices, hand-crafted tandoor specialties, and warm hospitality.',
      category: 'Restaurant & Dining',
      address: '42 Marine Drive, Colaba, Mumbai 400001',
      city: 'Mumbai',
      state: 'Maharashtra',
      postal: '400001',
      country: 'India',
      phone: '+91 22 4901 8822',
      email: 'hospitality@tajrestaurant.com',
      website: 'https://tajrestaurant.example.com',
      googleUrl: 'https://search.google.com/local/writereview?placeid=ChIJT-diiHkrODoRL9WRnRUDhzU',
      welcome:
        'Thank you for visiting Taj Restaurant! We would love to hear about your experience. Choose one of the ready-to-use review suggestions below, edit it to match your visit, and post it on Google.',
      heading: 'What did you like about our service?',
      allowPromptEdit: true,
      status: 'ACTIVE',
      prompt:
        'You are an AI review-writing assistant for Taj Restaurant. Generate natural, conversational review suggestions based on the business information. Use simple language and avoid exaggerated marketing statements. Generate three different review options with different writing styles.',
    },
    {
      id: horizonId,
      accId: 'acc-b2c-horizon-002',
      b2cId: 'b2c-horizon-002',
      locId: 'loc-horizon-002',
      ownership: 'DIRECT' as const,
      parentB2bId: null,
      billingMode: 'INDEPENDENT' as const,
      ownerId: horizonAdminId,
      staffId: null,
      name: 'Horizon Dental Studio',
      slug: 'horizon-dental',
      logo: 'https://images.unsplash.com/photo-1629909613654-28e377c37b09?w=240&h=240&fit=crop',
      desc: 'Modern family and cosmetic dentistry focused on gentle care, transparent treatment plans, and comfortable visits.',
      category: 'Healthcare & Dental',
      address: '118 Indiranagar 100 Feet Road, Bengaluru 560038',
      city: 'Bengaluru',
      state: 'Karnataka',
      postal: '560038',
      country: 'India',
      phone: '+91 80 4120 9933',
      email: 'care@horizondental.com',
      website: 'https://horizondental.example.com',
      googleUrl: 'https://g.page/r/horizon-dental-studio/review',
      welcome:
        'Thank you for visiting Horizon Dental Studio! Pick a suggested draft below, personalize it if needed, and share your honest feedback on Google.',
      heading: 'How was your visit with our dental care team?',
      allowPromptEdit: true,
      status: 'ACTIVE',
      prompt:
        'You are an AI review-writing assistant for Horizon Dental Studio. Create warm, trustworthy, plain-spoken Google review options grounded solely in the clinic profile.',
    },
    {
      id: auraId,
      accId: 'acc-b2c-aura-003',
      b2cId: 'b2c-aura-003',
      locId: 'loc-aura-003',
      ownership: 'DIRECT' as const,
      parentB2bId: null,
      billingMode: 'INDEPENDENT' as const,
      ownerId: null,
      staffId: null,
      name: 'Aura Wellness & Spa',
      slug: 'aura-wellness',
      logo: 'https://images.unsplash.com/photo-1540555700478-4be289fbecef?w=240&h=240&fit=crop',
      desc: 'Boutique holistic spa offering therapeutic massages, aromatherapy, and restorative wellness rituals.',
      category: 'Wellness & Spa',
      address: '75 Koregaon Park Lane 6, Pune 411001',
      city: 'Pune',
      state: 'Maharashtra',
      postal: '411001',
      country: 'India',
      phone: '+91 20 6789 4411',
      email: 'hello@aurawellness.com',
      website: 'https://aurawellness.example.com',
      googleUrl: 'https://g.page/r/aura-wellness-spa/review',
      welcome:
        'Thank you for unwinding at Aura Wellness & Spa! Choose a review suggestion below and customize it to reflect your session.',
      heading: 'What stood out during your wellness session?',
      allowPromptEdit: false,
      status: 'ACTIVE',
      prompt:
        'You are an AI review-writing assistant for Aura Wellness & Spa. Write calm, sincere, conversational review suggestions.',
    },
  ];

  for (const b of businesses) {
    await db.execute(
      `INSERT INTO accounts (account_id, account_type, account_name, account_slug, status, created_at, updated_at)
       VALUES ($1,'B2C',$2,$3,$4,$5,$6)`,
      [b.accId, b.name, b.slug, b.status, daysAgoIso(25), now],
    );

    await db.execute(
      `INSERT INTO b2c_accounts (b2c_id, account_id, ownership_type, parent_b2b_id, billing_mode, status, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [b.b2cId, b.accId, b.ownership, b.parentB2bId, b.billingMode, b.status, daysAgoIso(25), now],
    );

    await db.execute(
      `INSERT INTO businesses (
        business_id, b2c_id, business_name, business_slug, logo_url, description, category,
        address, contact_number, email, website_url, google_review_url,
        welcome_message, feedback_heading, allow_business_prompt_edit, status, created_at, updated_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)`,
      [
        b.id,
        b.b2cId,
        b.name,
        b.slug,
        b.logo,
        b.desc,
        b.category,
        b.address,
        b.phone,
        b.email,
        b.website,
        b.googleUrl,
        b.welcome,
        b.heading,
        b.allowPromptEdit,
        b.status,
        daysAgoIso(25),
        now,
      ],
    );

    await db.execute(
      `INSERT INTO business_locations (
        location_id, b2c_id, business_id, location_name, address, city, state, postal_code, country, google_review_url, created_at, updated_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [
        b.locId,
        b.b2cId,
        b.id,
        `${b.name} - ${b.city} Branch`,
        b.address,
        b.city,
        b.state,
        b.postal,
        b.country,
        b.googleUrl,
        daysAgoIso(25),
        now,
      ],
    );

    await db.execute(
      `INSERT INTO ai_configurations (
        configuration_id, business_id, provider_id, provider, api_id, api_endpoint, encrypted_api_key, api_key_hint,
        model_name, system_prompt, business_prompt, temperature, max_tokens, language, is_active, updated_at
      ) VALUES ($1,$2,'prov-local-007',$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
      [
        crypto.randomUUID(),
        b.id,
        'local_ai',
        `api-${b.slug}`,
        '',
        null,
        null,
        'reviewpulse-smart-v1',
        DEFAULT_SYSTEM_PROMPT,
        b.prompt,
        0.7,
        600,
        'English',
        true,
        now,
      ],
    );

    await db.execute(
      `INSERT INTO account_limits (
        limit_id, account_id, max_b2c_businesses, max_qr_per_b2c, max_locations_per_b2c, max_nfc_per_b2c,
        max_ai_generations_month, max_ai_tokens_month, max_scans_month, max_staff_users, updated_at
      ) VALUES ($1,$2,1,1,1,10,1000,500000,5000,3,$3)`,
      [`lim-${b.accId}`, b.accId, now],
    );

    if (b.ownership === 'DIRECT') {
      await db.execute(
        `INSERT INTO subscriptions (
          subscription_id, account_id, plan_id, billing_cycle, status, starts_at, ends_at, created_at, updated_at
        ) VALUES ($1,$2,'plan-b2c-starter','MONTHLY','ACTIVE',$3,$4,$5,$6)`,
        [crypto.randomUUID(), b.accId, now, nextMonth, now, now],
      );
    }

    if (b.ownerId) {
      await db.execute(
        `INSERT INTO account_members (member_id, account_id, user_id, role_id, status, created_at)
         VALUES ($1,$2,$3,2,'ACTIVE',$4)`,
        [crypto.randomUUID(), b.accId, b.ownerId, now],
      );
    }
    if (b.staffId) {
      await db.execute(
        `INSERT INTO account_members (member_id, account_id, user_id, role_id, status, created_at)
         VALUES ($1,$2,$3,3,'ACTIVE',$4)`,
        [crypto.randomUUID(), b.accId, b.staffId, now],
      );
    }
  }

  // Assign Business Users (including B2B staff assigned to Taj Restaurant)
  const assignments = [
    [tajId, tajAdminId],
    [tajId, tajStaffId],
    [tajId, b2bStaffId],
    [horizonId, horizonAdminId],
  ];

  for (const [bId, uId] of assignments) {
    await db.execute(
      `INSERT INTO business_users (id, business_id, user_id, assigned_at) VALUES ($1, $2, $3, $4)`,
      [crypto.randomUUID(), bId, uId, now],
    );
  }

  // 4. Create 1 QR + NFC Devices linked to each business's single location
  const devices = [
    {
      id: 'dev-taj-qr-1',
      businessId: tajId,
      locationId: 'loc-taj-001',
      type: 'QR',
      label: 'Table Tent QR — Main Dining',
      code: 'QR-TAJ-01',
      slug: 'taj-restaurant',
      scans: 48,
    },
    {
      id: 'dev-taj-nfc-1',
      businessId: tajId,
      locationId: 'loc-taj-001',
      type: 'NFC',
      label: 'Reception Counter NFC Stand',
      code: 'NFC-TAJ-01',
      slug: 'taj-restaurant',
      scans: 34,
    },
    {
      id: 'dev-horizon-qr-1',
      businessId: horizonId,
      locationId: 'loc-horizon-002',
      type: 'QR',
      label: 'Check-Out Desk QR Card',
      code: 'QR-HOR-01',
      slug: 'horizon-dental',
      scans: 29,
    },
    {
      id: 'dev-horizon-nfc-1',
      businessId: horizonId,
      locationId: 'loc-horizon-002',
      type: 'NFC',
      label: 'Waiting Lounge NFC Tap',
      code: 'NFC-HOR-01',
      slug: 'horizon-dental',
      scans: 19,
    },
    {
      id: 'dev-aura-qr-1',
      businessId: auraId,
      locationId: 'loc-aura-003',
      type: 'QR',
      label: 'Spa Lounge QR Plaque',
      code: 'QR-AUR-01',
      slug: 'aura-wellness',
      scans: 22,
    },
  ];

  for (const dev of devices) {
    const redirectUrl = `${baseUrl}/${dev.slug}?source=${dev.type.toLowerCase()}&device=${dev.code}`;
    await db.execute(
      `INSERT INTO qr_nfc_devices (
        device_id, business_id, location_id, device_type, device_label, device_code, redirect_url, status, scan_count, created_at, updated_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [dev.id, dev.businessId, dev.locationId, dev.type, dev.label, dev.code, redirectUrl, 'ACTIVE', dev.scans, daysAgoIso(20), now],
    );
  }

  // 5. Seed Multi-Day Analytics & Copied History
  const sampleEvents: Array<{ biz: string; loc: string; b2b: string | null; dev: string | null; type: string; daysAgo: number }> = [];
  for (let d = 0; d < 18; d++) {
    const visits = 2 + (d % 4);
    for (let i = 0; i < visits; i++) {
      const biz = i % 3 === 0 ? tajId : i % 3 === 1 ? horizonId : auraId;
      const loc = biz === tajId ? 'loc-taj-001' : biz === horizonId ? 'loc-horizon-002' : 'loc-aura-003';
      const b2b = biz === tajId ? abcB2bId : null;
      const isNfc = (d + i) % 3 === 0;
      const dev =
        biz === tajId
          ? isNfc
            ? 'dev-taj-nfc-1'
            : 'dev-taj-qr-1'
          : biz === horizonId
            ? isNfc
              ? 'dev-horizon-nfc-1'
              : 'dev-horizon-qr-1'
            : 'dev-aura-qr-1';

      sampleEvents.push({ biz, loc, b2b, dev, type: isNfc ? 'NFC_SCAN' : 'QR_SCAN', daysAgo: d });
      sampleEvents.push({ biz, loc, b2b, dev, type: 'PAGE_VISIT', daysAgo: d });
      if ((d + i) % 2 === 0) {
        sampleEvents.push({ biz, loc, b2b, dev, type: 'AI_GENERATION', daysAgo: d });
        sampleEvents.push({ biz, loc, b2b, dev, type: 'REVIEW_COPIED', daysAgo: d });
      }
    }
  }

  for (const ev of sampleEvents) {
    await db.execute(
      `INSERT INTO engagement_analytics (analytics_id, business_id, parent_b2b_id, location_id, device_id, event_type, session_id, metadata, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [
        crypto.randomUUID(),
        ev.biz,
        ev.b2b,
        ev.loc,
        ev.dev,
        ev.type,
        `seed-sess-${ev.daysAgo}-${ev.biz.slice(0, 6)}`,
        null,
        daysAgoIso(ev.daysAgo, 10 + (ev.daysAgo % 9)),
      ],
    );
  }

  const sampleCopiedHistory = [
    {
      biz: tajId,
      loc: 'loc-taj-001',
      style: 'Friendly',
      text: 'Loved the authentic Indian fine dining at Taj Restaurant. The seasonal spices and tandoor specialties were memorable.',
      dev: 'QR-TAJ-01',
      days: 1,
    },
    {
      biz: horizonId,
      loc: 'loc-horizon-002',
      style: 'Short',
      text: 'Gentle care and transparent treatment plan at Horizon Dental Studio. Very comfortable visit.',
      dev: 'NFC-HOR-01',
      days: 2,
    },
  ];

  for (const item of sampleCopiedHistory) {
    const cId = crypto.randomUUID();
    const ts = daysAgoIso(item.days, 14);
    await db.execute(
      `INSERT INTO ai_comments (
        comment_id, business_id, style_label, comment_text, language, provider_used, status, created_at, copied_at
      ) VALUES ($1,$2,$3,$4,'English','local_ai','COPIED',$5,$5)`,
      [cId, item.biz, item.style, item.text, ts],
    );
    await db.execute(
      `INSERT INTO copied_comment_history (
        history_id, business_id, location_id, comment_id, style_label, original_comment, copied_comment,
        language, provider_used, session_id, device_code, copied_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$6,'English','local_ai','seed-session',$7,$8)`,
      [crypto.randomUUID(), item.biz, item.loc, cId, item.style, item.text, item.dev, ts],
    );
  }

  await db.execute(
    `INSERT INTO audit_logs (log_id, user_id, account_id, business_id, action, details, created_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [crypto.randomUUID(), superAdminId, superAccId, null, 'SYSTEM_SEEDED', '3-tier SaaS demo data seeded', now],
  );
}

if (process.argv[1] && process.argv[1].endsWith('seed.ts')) {
  import('dotenv/config')
    .then(() => initDatabase())
    .then(() => seedIfEmpty())
    .then(() => {
      console.log('Database seeded successfully.');
      process.exit(0);
    })
    .catch((err) => {
      console.error('Seed failed:', err);
      process.exit(1);
    });
}
