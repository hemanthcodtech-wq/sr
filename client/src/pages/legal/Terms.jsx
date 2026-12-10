import React from 'react';
import { Link } from 'react-router-dom';
import { FileText, ShieldCheck } from 'lucide-react';

const Terms = () => {
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-12 space-y-8">
      <div className="border-b border-slate-200 pb-4 space-y-1.5">
        <div className="flex items-center gap-2 text-xs font-bold text-[#0f8a48] uppercase tracking-wider">
          <FileText className="w-4 h-4" />
          <span>Legal &amp; Razorpay Merchant Compliance</span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
          Terms and Conditions
        </h1>
        <p className="text-xs text-slate-500">
          Website: <strong>https://srivenkateswaraindia.com</strong> &amp;{' '}
          <strong>https://www.srivenkateswaraindia.com</strong> • Effective Date: December 2026
        </p>
      </div>

      <div className="bright-card p-6 sm:p-8 rounded-3xl border border-slate-200 bg-white space-y-6 text-sm text-slate-600 leading-relaxed shadow-xs">
        <section className="space-y-2">
          <h2 className="text-base font-bold text-slate-900">1. Acceptance of Terms &amp; Platform Overview</h2>
          <p>
            Welcome to <strong>Sri Venkateswara India</strong> (&ldquo;SR Multi-Vendor Marketplace&rdquo;, &ldquo;Platform&rdquo;, &ldquo;we&rdquo;, &ldquo;us&rdquo;, or &ldquo;our&rdquo;), accessible at{' '}
            <a href="https://srivenkateswaraindia.com" className="text-[#0f8a48] font-semibold hover:underline">
              https://srivenkateswaraindia.com
            </a>{' '}
            and{' '}
            <a href="https://www.srivenkateswaraindia.com" className="text-[#0f8a48] font-semibold hover:underline">
              https://www.srivenkateswaraindia.com
            </a>
            . By accessing, browsing, registering an account, purchasing products, or subscribing to a Merchant Plan on our Platform, you agree to be legally bound by these Terms and Conditions, our{' '}
            <Link to="/privacy-policy" className="text-[#0f8a48] font-semibold hover:underline">
              Privacy Policy
            </Link>
            ,{' '}
            <Link to="/return-refund" className="text-[#0f8a48] font-semibold hover:underline">
              Return &amp; Refund Policy
            </Link>
            , and{' '}
            <Link to="/shipping-policy" className="text-[#0f8a48] font-semibold hover:underline">
              Shipping Policy
            </Link>
            .
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-base font-bold text-slate-900">2. User Eligibility &amp; Account Security</h2>
          <p>
            To place orders or register as a seller on Sri Venkateswara India, you must be at least 18 years of age and legally capable of entering into binding contracts under the Indian Contract Act, 1872. You are responsible for maintaining the confidentiality of your account credentials, OTPs, and all activities carried out under your account.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-base font-bold text-slate-900">3. Multi-Vendor Marketplace &amp; Product Information</h2>
          <p>
            Sri Venkateswara India operates an online multi-vendor e-commerce marketplace connecting independent third-party merchants (&ldquo;Sellers&rdquo; / &ldquo;Vendors&rdquo;) and direct catalog suppliers with buyers across India. All product prices are listed in Indian Rupees (INR / ₹) and are inclusive of applicable GST unless explicitly stated otherwise. We reserve the right to correct typographical or pricing errors and cancel any order affected by an incorrect listing, with a full refund issued immediately if payment was captured.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-base font-bold text-slate-900">4. Payments &amp; Razorpay Checkout Terms</h2>
          <p>
            All online payments on Sri Venkateswara India—including customer product purchases and merchant plan activations—are processed securely through <strong>Razorpay Software Private Limited</strong> (&ldquo;Razorpay&rdquo;), supporting UPI, RuPay, Visa, Mastercard, NetBanking, and eligible wallets.
          </p>
          <ul className="list-disc pl-5 space-y-1 text-slate-600">
            <li>
              <strong>PCI-DSS Security:</strong> We do not store your complete card numbers, CVV, or banking PINs on our servers. All payment credentials are encrypted and handled directly by Razorpay&apos;s PCI-DSS compliant infrastructure.
            </li>
            <li>
              <strong>Payment Authorization:</strong> All orders on Sri Venkateswara India are prepaid online; orders are confirmed only upon successful payment authorization from Razorpay. Cash on Delivery is not supported.
            </li>
            <li>
              <strong>Failed / Debited Transactions:</strong> In the rare event an amount is debited from your bank/UPI account but the order is not confirmed due to a network timeout, Razorpay automatically reconciles and reverses the amount to your source account within 5–7 business days.
            </li>
          </ul>
        </section>

        <section className="space-y-2">
          <h2 className="text-base font-bold text-slate-900">5. Merchant Plan (₹999), KYC Verification &amp; Seller Payouts</h2>
          <p>
            Businesses and individuals wishing to sell on Sri Venkateswara India must complete merchant registration, submit valid KYC documents (Aadhaar, PAN, and GSTIN where applicable), and purchase the designated Merchant Partner Plan (standard ₹999 activation plan or other plan tiers listed at checkout).
          </p>
          <ul className="list-disc pl-5 space-y-1 text-slate-600">
            <li>
              <strong>Plan Activation:</strong> Merchant subscription/activation fees are non-refundable once the seller store dashboard is activated and verified.
            </li>
            <li>
              <strong>Settlements:</strong> Customer order proceeds are reconciled by Platform Administration and net seller earnings (after applicable platform fees/commissions) are credited to the vendor&apos;s verified bank account as per the settlement schedule.
            </li>
            <li>
              <strong>Referral Rewards:</strong> Eligible referral bonuses (e.g., ₹500 on verified merchant onboarding) are credited strictly in accordance with active platform referral terms and are subject to anti-fraud verification.
            </li>
          </ul>
        </section>

        <section className="space-y-2">
          <h2 className="text-base font-bold text-slate-900">6. Shipping, Order Cancellation &amp; Refunds</h2>
          <p>
            Orders are typically dispatched within 24–48 hours and delivered across India within 2–7 business days. Customers may cancel an order prior to dispatch. Once delivered, returns or replacements are accepted within 7 calendar days for damaged, defective, or incorrect items supported by unboxing/product proof. Approved refunds are processed back to the original payment method via Razorpay within 5–7 business days. See our{' '}
            <Link to="/return-refund" className="text-[#0f8a48] font-semibold hover:underline">
              Return &amp; Refund Policy
            </Link>{' '}
            and{' '}
            <Link to="/shipping-policy" className="text-[#0f8a48] font-semibold hover:underline">
              Shipping Policy
            </Link>{' '}
            for full details.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-base font-bold text-slate-900">7. Prohibited Items &amp; Acceptable Use</h2>
          <p>
            Sellers and users are strictly prohibited from listing, purchasing, or promoting counterfeit goods, illegal substances, weapons, hazardous materials, pirated software, adult/obscene content, or any items restricted under Indian law or Razorpay&apos;s Acceptable Use Policy. Violation will result in immediate account termination, delisting, and legal reporting where required.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-base font-bold text-slate-900">8. Intellectual Property &amp; Limitation of Liability</h2>
          <p>
            All trademarks, logos, website UI, text, and software on srivenkateswaraindia.com belong to Sri Venkateswara India or its respective licensors. To the maximum extent permitted by applicable law, Sri Venkateswara India shall not be liable for indirect, incidental, or consequential damages arising from third-party courier delays, force majeure events, or misuse of purchased products.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-base font-bold text-slate-900">9. Governing Law &amp; Dispute Resolution</h2>
          <p>
            These Terms and Conditions are governed by and construed in accordance with the laws of India, including the Information Technology Act, 2000 and the Consumer Protection Act, 2019. Any disputes arising out of or relating to transactions on the Platform shall be subject to the exclusive jurisdiction of competent courts in Bengaluru, Karnataka, India.
          </p>
        </section>

        <section className="space-y-2 pt-2 border-t border-slate-100">
          <div className="flex items-center gap-2 text-slate-900 font-bold text-base">
            <ShieldCheck className="w-4 h-4 text-[#0f8a48]" />
            <h2>10. Grievance Officer &amp; Customer Support</h2>
          </div>
          <p>
            For questions regarding orders, Razorpay payments, refunds, or these Terms and Conditions, please contact us:
          </p>
          <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 text-xs sm:text-sm space-y-1">
            <p>
              <strong>Legal Entity / Platform:</strong> Sri Venkateswara India (SR Multi-Vendor Marketplace)
            </p>
            <p>
              <strong>Address:</strong> RS Commercial Complex, Whitefield Main Road, Bengaluru, Karnataka - 560066, India
            </p>
            <p>
              <strong>Support Email:</strong> support@srivenkateswaraindia.com
            </p>
            <p>
              <strong>Support Phone:</strong> +91 98765 43210 (Mon – Sat, 9:00 AM – 9:00 PM IST)
            </p>
          </div>
        </section>
      </div>
    </div>
  );
};

export default Terms;
