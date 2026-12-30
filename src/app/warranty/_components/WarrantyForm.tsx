"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CustomSelect, DatePicker } from "./Pickers";
import { UploadCard } from "./UploadCard";
import { AddressAutocomplete } from "./AddressAutocomplete";
import { ProductNameAutocomplete } from "./ProductNameAutocomplete";
import { RateLimitModal } from "./RateLimitModal";
import { SerialHelpModal, defaultSerialTab } from "./SerialHelpModal";
import { SubmittingOverlay, type SubmitStage } from "./SubmittingOverlay";
import { InfoTooltip } from "./InfoTooltip";
import type { WarrantyPayload } from "@/types/warranty";
import { gtagEvent } from "@/lib/gtag";
import { flattenHdrPhoto } from "@/lib/flatten-photo";

const COUNTRIES = [
    "Afghanistan",
    "Albania",
    "Algeria",
    "American Samoa",
    "Andorra",
    "Angola",
    "Anguilla",
    "Antarctica",
    "Antigua and Barbuda",
    "Argentina",
    "Armenia",
    "Aruba",
    "Australia",
    "Austria",
    "Azerbaijan",
    "Bahamas",
    "Bahrain",
    "Bangladesh",
    "Barbados",
    "Belarus",
    "Belgium",
    "Belize",
    "Benin",
    "Bermuda",
    "Bhutan",
    "Bolivia",
    "Bosnia and Herzegovina",
    "Botswana",
    "Brazil",
    "Brunei",
    "Bulgaria",
    "Burkina Faso",
    "Burundi",
    "Cambodia",
    "Cameroon",
    "Canada",
    "Cape Verde",
    "Cayman Islands",
    "Central African Republic",
    "Chad",
    "Chile",
    "China",
    "Colombia",
    "Comoros",
    "Congo",
    "Costa Rica",
    "Croatia",
    "Cuba",
    "Cyprus",
    "Czech Republic",
    "Denmark",
    "Djibouti",
    "Dominica",
    "Dominican Republic",
    "East Timor",
    "Ecuador",
    "Egypt",
    "El Salvador",
    "Equatorial Guinea",
    "Eritrea",
    "Estonia",
    "Ethiopia",
    "Fiji",
    "Finland",
    "France",
    "French Guiana",
    "French Polynesia",
    "Gabon",
    "Gambia",
    "Georgia",
    "Germany",
    "Ghana",
    "Gibraltar",
    "Greece",
    "Greenland",
    "Grenada",
    "Guam",
    "Guatemala",
    "Guinea",
    "Guinea-Bissau",
    "Guyana",
    "Haiti",
    "Honduras",
    "Hong Kong",
    "Hungary",
    "Iceland",
    "India",
    "Indonesia",
    "Iran",
    "Iraq",
    "Ireland",
    "Israel",
    "Italy",
    "Jamaica",
    "Japan",
    "Jordan",
    "Kazakhstan",
    "Kenya",
    "Kiribati",
    "North Korea",
    "South Korea",
    "Kuwait",
    "Kyrgyzstan",
    "Laos",
    "Latvia",
    "Lebanon",
    "Lesotho",
    "Liberia",
    "Libya",
    "Liechtenstein",
    "Lithuania",
    "Luxembourg",
    "North Macedonia",
    "Madagascar",
    "Malawi",
    "Malaysia",
    "Maldives",
    "Mali",
    "Malta",
    "Marshall Islands",
    "Mauritania",
    "Mauritius",
    "Mexico",
    "Micronesia",
    "Moldova",
    "Monaco",
    "Mongolia",
    "Montenegro",
    "Montserrat",
    "Morocco",
    "Mozambique",
    "Myanmar",
    "Namibia",
    "Nauru",
    "Nepal",
    "Netherlands",
    "New Zealand",
    "Nicaragua",
    "Niger",
    "Nigeria",
    "Norway",
    "Northern Mariana Islands",
    "Oman",
    "Pakistan",
    "Palau",
    "Palestine",
    "Panama",
    "Papua New Guinea",
    "Paraguay",
    "Peru",
    "Philippines",
    "Poland",
    "Portugal",
    "Puerto Rico",
    "Qatar",
    "Romania",
    "Russia",
    "Rwanda",
    "Saint Kitts and Nevis",
    "Saint Lucia",
    "Saint Vincent and the Grenadines",
    "Samoa",
    "San Marino",
    "Sao Tome and Principe",
    "Saudi Arabia",
    "Senegal",
    "Serbia and Montenegro",
    "Seychelles",
    "Sierra Leone",
    "Singapore",
    "Slovakia",
    "Slovenia",
    "Solomon Islands",
    "Somalia",
    "South Africa",
    "Spain",
    "Sri Lanka",
    "Sudan",
    "Suriname",
    "Swaziland",
    "Sweden",
    "Switzerland",
    "Syria",
    "Taiwan",
    "Tajikistan",
    "Tanzania",
    "Thailand",
    "Togo",
    "Tonga",
    "Trinidad and Tobago",
    "Tunisia",
    "Turkey",
    "Turkmenistan",
    "Tuvalu",
    "Uganda",
    "Ukraine",
    "United Arab Emirates",
    "United Kingdom",
    "United States",
    "Uruguay",
    "Uzbekistan",
    "Vanuatu",
    "Vatican City",
    "Venezuela",
    "Vietnam",
    "Virgin Islands, British",
    "Virgin Islands, U.S.",
    "Yemen",
    "Zambia",
    "Zimbabwe"
];

const PARTNER_TYPES = [
    "Surfshop",
    "Partner",
    "Team Rider",
    "Promo Rider",
    "Direct customer",
];

const PRODUCT_CATEGORIES = [
    "Windsurf-Boards",
    "Sail",
    "Rig Components",
    "Wingboard",
    "Wing",
    "Foil",
    "SUP",
    "Accessory",
    "Other",
];

const PROBLEM_MAX = 200;
const EMAIL_RX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

class RateLimitError extends Error {
  constructor(
    public info: { limit: number; retryAfterSeconds: number },
  ) {
    super("rate-limited");
    this.name = "RateLimitError";
  }
}

async function uploadFile(
  submissionId: string,
  slot: string,
  file: File,
): Promise<string> {
  const res = await fetch("/api/upload-url", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ submissionId, slot, filename: file.name, contentType: file.type }),
  });
  if (res.status === 429) {
    const body = (await res.json().catch(() => ({}))) as {
      limit?: number;
      retryAfterSeconds?: number;
    };
    throw new RateLimitError({
      limit: body.limit ?? 5,
      retryAfterSeconds: Math.max(1, body.retryAfterSeconds ?? 3600),
    });
  }
  if (!res.ok) throw new Error("Failed to get upload URL");
  const { presignedUrl, publicUrl } = await res.json();
  const put = await fetch(presignedUrl, {
    method: "PUT",
    headers: { "Content-Type": file.type },
    body: file,
  });
  if (!put.ok) throw new Error(`Upload failed: ${put.status}`);
  return publicUrl;
}

/* ---------- Small input helpers ---------- */

function Field({
    id,
    label,
    type = "text",
    required,
    colSpan,
    value,
    onChange,
    hint,
    status,
    autoComplete = "off",
    inputMode,
    pattern,
    info,
}: {
    id: string;
    label: string;
    type?: string;
    required?: boolean;
    colSpan?: string;
    value?: string;
    onChange?: (v: string) => void;
    hint?: string;
    status?: "ok" | "error";
    autoComplete?: string;
    inputMode?: "text" | "numeric" | "decimal" | "tel" | "search" | "email" | "url";
    pattern?: string;
    info?: string;
}) {
    const controlled = value !== undefined;
    return (
        <div className={colSpan ?? ""}>
            <div className="field" data-status={status ?? undefined}>
                <input
                    id={id}
                    name={id}
                    type={type}
                    placeholder=" "
                    autoComplete={autoComplete}
                    inputMode={inputMode}
                    pattern={pattern}
                    value={controlled ? value : undefined}
                    onChange={controlled ? (e) => onChange?.(e.target.value) : undefined}
                />
                <label htmlFor={id}>
                    {label}
                    {required && <span className="req">*</span>}
                </label>
                <span className="field-bar" />
                {info && <InfoTooltip label={label} text={info} />}
            </div>
            {hint && <FieldHint text={hint} status={status} />}
        </div>
    );
}

function FieldHint({
    text,
    status,
}: {
    text: string;
    status?: "ok" | "error";
}) {
    return (
        <p
            className={`field-hint ${status === "ok" ? "is-ok" : status === "error" ? "is-error" : ""
                }`}
        >
            {status === "ok" && (
                <svg viewBox="0 0 12 12" fill="none" aria-hidden>
                    <circle cx="6" cy="6" r="5.5" fill="currentColor" />
                    <path
                        d="M3.5 6l1.8 1.8L8.5 4.5"
                        stroke="#fff"
                        strokeWidth="1.4"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                    />
                </svg>
            )}
            {status === "error" && (
                <svg viewBox="0 0 12 12" fill="none" aria-hidden>
                    <circle cx="6" cy="6" r="5.5" fill="currentColor" />
                    <path
                        d="M6 3v3.5M6 8.25v.25"
                        stroke="#fff"
                        strokeWidth="1.4"
                        strokeLinecap="round"
                    />
                </svg>
            )}
            <span>{text}</span>
        </p>
    );
}

function SectionHeading({ children }: { children: React.ReactNode }) {
    return (
        <div className="mt-14 mb-6 flex items-center gap-4">
            <span className="section-title">{children}</span>
            <span className="h-px flex-1 bg-rule" />
        </div>
    );
}

/* ---------- The form ---------- */

export function WarrantyForm() {
    const [email, setEmail] = useState("");
    const [confirmEmail, setConfirmEmail] = useState("");
    const [productCategory, setProductCategory] = useState("");
    const [problem, setProblem] = useState("");
    const [purchaseDate, setPurchaseDate] = useState<Date | null>(null);
    const [failureDate, setFailureDate] = useState<Date | null>(null);
    const [daysOfUse, setDaysOfUse] = useState("");
    const [submitting, setSubmitting] = useState(false);
    const [submitError, setSubmitError] = useState<string | null>(null);
    const [submitSuccess, setSubmitSuccess] = useState(false);
    const [lastSubmissionId, setLastSubmissionId] = useState<string | null>(null);
    const [activeSubmissionId, setActiveSubmissionId] = useState<string | null>(null);
    const [stages, setStages] = useState<SubmitStage[]>([]);
    const [rateLimited, setRateLimited] = useState<
      { limit: number; retryAfterSeconds: number } | null
    >(null);
    const [serialHelp, setSerialHelp] = useState<{ x: number; y: number } | null>(null);

    const [typeOfPartner, setTypeOfPartner] = useState("");
    const [countryOfPurchase, setCountryOfPurchase] = useState("");
    const [sku, setSku] = useState("");
    const [ean, setEan] = useState("");
    const [dataPolicyAccepted, setDataPolicyAccepted] = useState(false);
    const [attemptedSubmit, setAttemptedSubmit] = useState(false);

    const [textFields, setTextFields] = useState({
        name: "",
        surname: "",
        address: "",
        invoiceNumber: "",
        invoiceIssuedBy: "",
        productName: "",
        serialNumber: "",
    });

    const formRef = useRef<HTMLFormElement>(null);
    const formStartedRef = useRef(false);

    const snapshotText = () => {
        if (!formStartedRef.current) {
            formStartedRef.current = true;
            gtagEvent("warranty_form_start");
        }
        const f = formRef.current;
        if (!f) return;
        const fd = new FormData(f);
        setTextFields({
            name: String(fd.get("name") ?? "").trim(),
            surname: String(fd.get("surname") ?? "").trim(),
            address: String(fd.get("address") ?? "").trim(),
            invoiceNumber: String(fd.get("invoiceNumber") ?? "").trim(),
            invoiceIssuedBy: String(fd.get("invoiceIssuedBy") ?? "").trim(),
            productName: String(fd.get("productName") ?? "").trim(),
            serialNumber: String(fd.get("serialNumber") ?? "").trim(),
        });
    };

    const [files, setFiles] = useState<{
        invoice: File | null;
        serial: File | null;
        full: File | null;
        closeup: File | null;
        extra: File | null;
    }>({ invoice: null, serial: null, full: null, closeup: null, extra: null });

    const emailValid = EMAIL_RX.test(email);
    const emailHint =
        email.length === 0
            ? undefined
            : emailValid
                ? "Looks good"
                : "Enter a valid email address";
    const emailStatus: "ok" | "error" | undefined =
        email.length === 0 ? undefined : emailValid ? "ok" : "error";

    const confirmMatches = confirmEmail.length > 0 && confirmEmail === email;
    const confirmHint =
        confirmEmail.length === 0
            ? undefined
            : confirmMatches
                ? "Email addresses match"
                : "Does not match email above";
    const confirmStatus: "ok" | "error" | undefined =
        confirmEmail.length === 0 ? undefined : confirmMatches ? "ok" : "error";

    const problemCount = problem.trim().length;
    const problemOk = problemCount > 0 && problemCount <= PROBLEM_MAX;

    const daysOfUseTrimmed = daysOfUse.trim();
    const daysOfUseValid = /^\d+$/.test(daysOfUseTrimmed);
    const daysOfUseOk = daysOfUseValid;
    const daysOfUseHint =
        daysOfUseTrimmed.length === 0
            ? "Approximate is fine — e.g. 30"
            : daysOfUseValid
                ? Number(daysOfUseTrimmed) === 1
                    ? "1 day of use recorded"
                    : `${Number(daysOfUseTrimmed)} days of use recorded`
                : "Enter a whole number of days";
    const daysOfUseStatus: "ok" | "error" | undefined =
        daysOfUseTrimmed.length === 0
            ? undefined
            : daysOfUseValid
                ? "ok"
                : "error";

    const today = new Date();

    const allFilesPresent = Boolean(
        files.invoice && files.serial && files.full && files.closeup,
    );
    const emailOk =
        emailValid && (confirmEmail === "" || confirmEmail === email);
    const formValid =
        !!textFields.name &&
        !!textFields.surname &&
        emailOk &&
        !!typeOfPartner &&
        !!textFields.address &&
        !!textFields.invoiceNumber &&
        !!purchaseDate &&
        !!textFields.invoiceIssuedBy &&
        !!countryOfPurchase &&
        !!textFields.productName &&
        !!productCategory &&
        !!textFields.serialNumber &&
        !!failureDate &&
        daysOfUseOk &&
        problemOk &&
        allFilesPresent &&
        dataPolicyAccepted;

    const missingFields = (): { id: string; label: string }[] => {
        const m: { id: string; label: string }[] = [];
        if (!textFields.name) m.push({ id: "name", label: "Name" });
        if (!textFields.surname) m.push({ id: "surname", label: "Surname" });
        if (!emailOk) m.push({ id: "email", label: "Email" });
        if (!typeOfPartner) m.push({ id: "typeOfPartner", label: "Type of partner" });
        if (!textFields.address) m.push({ id: "address", label: "Address" });
        if (!textFields.invoiceNumber) m.push({ id: "invoiceNumber", label: "Invoice number" });
        if (!purchaseDate) m.push({ id: "dateOfPurchase", label: "Date of purchase" });
        if (!textFields.invoiceIssuedBy) m.push({ id: "invoiceIssuedBy", label: "Invoice issued by" });
        if (!countryOfPurchase) m.push({ id: "countryOfPurchase", label: "Country of purchase" });
        if (!textFields.productName) m.push({ id: "productName", label: "Product name" });
        if (!productCategory) m.push({ id: "productCategory", label: "Product category" });
        if (!textFields.serialNumber) m.push({ id: "serialNumber", label: "Serial number" });
        if (!failureDate) m.push({ id: "dateOfFailure", label: "Date of product failure" });
        if (!daysOfUseOk) m.push({ id: "daysOfUse", label: "Approximate days of use" });
        if (!problemOk) m.push({ id: "problem", label: "Problem description" });
        if (!files.invoice) m.push({ id: "uploadInvoice", label: "Invoice upload" });
        if (!files.serial) m.push({ id: "uploadSerial", label: "Serial number photo" });
        if (!files.full) m.push({ id: "uploadFull", label: "Full product photo" });
        if (!files.closeup) m.push({ id: "uploadCloseup", label: "Closeup photo" });
        if (!dataPolicyAccepted) m.push({ id: "dataPolicy", label: "Data Policy agreement" });
        return m;
    };

    async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
        e.preventDefault();
        setSubmitError(null);
        setSubmitSuccess(false);
        gtagEvent("warranty_form_submit_attempt");
        if (!formValid) {
            setAttemptedSubmit(true);
            const missing = missingFields();
            gtagEvent("warranty_form_validation_error", { missing_field_count: missing.length });
            const first = missing[0];
            if (first) {
                const el = document.getElementById(first.id);
                if (el) {
                    el.scrollIntoView({ behavior: "smooth", block: "center" });
                    if (el instanceof HTMLElement) {
                        setTimeout(() => el.focus?.({ preventScroll: true }), 400);
                    }
                }
            }
            return;
        }
        setAttemptedSubmit(false);
        setSubmitting(true);
        const formEl = e.currentTarget;
        const submissionId = crypto.randomUUID();

        setActiveSubmissionId(submissionId);
        const initialStages: SubmitStage[] = [
            { key: "invoice", label: "Invoice / proof of purchase", status: "pending" },
            { key: "serial", label: "Serial number photo", status: "pending" },
            { key: "full", label: "Full product photo", status: "pending" },
            { key: "closeup", label: "Closeup photo", status: "pending" },
            ...(files.extra
                ? [{ key: "extra", label: "Additional file", status: "pending" } as SubmitStage]
                : []),
            { key: "record", label: "Transmit warranty record", status: "pending" },
        ];
        setStages(initialStages);
        const setStage = (key: string, status: SubmitStage["status"]) =>
            setStages((prev) => prev.map((s) => (s.key === key ? { ...s, status } : s)));
        try {
            const formData = new FormData(formEl);
            const uploads: Record<string, string> = {};
            const fileEntries: [string, File | null][] = [
                ["invoice", files.invoice],
                ["serial", files.serial],
                ["full", files.full],
                ["closeup", files.closeup],
                ["extra", files.extra],
            ];
            for (const [slot, file] of fileEntries) {
                if (file) {
                    setStage(slot, "active");
                    gtagEvent("warranty_file_upload_start", { slot, file_type: file.type });
                    uploads[slot] = await uploadFile(submissionId, slot, await flattenHdrPhoto(file));
                    setStage(slot, "done");
                    gtagEvent("warranty_file_upload_complete", { slot, file_size_kb: Math.round(file.size / 1024) });
                }
            }
            setStage("record", "active");

            const payload: WarrantyPayload = {
                submissionId,
                name: String(formData.get("name") ?? ""),
                surname: String(formData.get("surname") ?? ""),
                company: String(formData.get("company") ?? ""),
                email: String(formData.get("email") ?? ""),
                phone: String(formData.get("phone") ?? ""),
                typeOfPartner: String(formData.get("typeOfPartner") ?? ""),
                address: String(formData.get("address") ?? ""),
                invoiceNumber: String(formData.get("invoiceNumber") ?? ""),
                invoiceIssuedBy: String(formData.get("invoiceIssuedBy") ?? ""),
                dateOfPurchase: String(formData.get("dateOfPurchase") ?? ""),
                countryOfPurchase: String(formData.get("countryOfPurchase") ?? ""),
                sku: String(formData.get("sku") ?? ""),
                ean: String(formData.get("ean") ?? ""),
                productName: String(formData.get("productName") ?? ""),
                productCategory: String(formData.get("productCategory") ?? ""),
                serialNumber: String(formData.get("serialNumber") ?? ""),
                dateOfFailure: String(formData.get("dateOfFailure") ?? ""),
                daysOfUse: daysOfUseTrimmed,
                problemDescription: String(formData.get("problem") ?? ""),
                fileUrls: {
                    invoice: uploads.invoice ?? "",
                    serial: uploads.serial ?? "",
                    full: uploads.full ?? "",
                    closeup: uploads.closeup ?? "",
                    extra: uploads.extra ?? "",
                },
                dataPolicyAccepted: formData.get("dataPolicy") === "on",
            };

            const res = await fetch("/api/warranty", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload),
            });
            if (res.status === 429) {
                const body = (await res.json().catch(() => ({}))) as {
                    limit?: number;
                    retryAfterSeconds?: number;
                };
                gtagEvent("warranty_rate_limited", { endpoint: "warranty" });
                setRateLimited({
                    limit: body.limit ?? 5,
                    retryAfterSeconds: Math.max(1, body.retryAfterSeconds ?? 3600),
                });
                return;
            }
            if (!res.ok) {
                const body = await res.json().catch(() => ({}));
                throw new Error(
                    body.error
                        ? `${body.error} (ref: ${submissionId})`
                        : `Submission failed (ref: ${submissionId})`,
                );
            }
            const body = (await res.json().catch(() => ({}))) as {
                submissionId?: string;
            };
            const confirmedSubmissionId = body.submissionId ?? submissionId;
            gtagEvent("warranty_submitted", {
                submission_id: confirmedSubmissionId,
                product_category: String(payload.productCategory),
                country_of_purchase: String(payload.countryOfPurchase),
            });
            setStage("record", "done");
            await new Promise((r) => setTimeout(r, 850));

            formEl.reset();
            setEmail("");
            setConfirmEmail("");
            setProblem("");
            setProductCategory("");
            setPurchaseDate(null);
            setFailureDate(null);
            setDaysOfUse("");
            setTypeOfPartner("");
            setCountryOfPurchase("");
            setSku("");
            setEan("");
            setDataPolicyAccepted(false);
            setTextFields({
                name: "",
                surname: "",
                address: "",
                invoiceNumber: "",
                invoiceIssuedBy: "",
                productName: "",
                serialNumber: "",
            });
            setFiles({ invoice: null, serial: null, full: null, closeup: null, extra: null });
            setLastSubmissionId(confirmedSubmissionId);
            setSubmitSuccess(true);
        } catch (err) {
            if (err instanceof RateLimitError) {
                gtagEvent("warranty_rate_limited", { endpoint: "upload" });
                setRateLimited(err.info);
            } else {
                gtagEvent("warranty_submit_error", { message: err instanceof Error ? err.message : "unknown" });
                setSubmitError(err instanceof Error ? err.message : "Submission failed");
            }
        } finally {
            setSubmitting(false);
            setStages([]);
            setActiveSubmissionId(null);
        }
    }

    return (
      <>
        <form
            ref={formRef}
            className="border-t-2 border-cyan pt-8 sm:pt-10"
            onSubmit={handleSubmit}
            onInput={snapshotText}
            autoComplete="off"
            noValidate
        >
            {/* Form header */}
            <div className="mb-8 text-center">
                <h2 className="font-display text-[22px] font-bold uppercase tracking-[0.18em] text-cyan md:text-[28px]">
                    Warranty Form
                </h2>
            </div>

            <SectionHeading>Personal Details</SectionHeading>
            <div className="grid gap-x-10 gap-y-2 md:grid-cols-2">
                <Field id="name" label="Name" required />
                <Field id="surname" label="Surname" required />
                <Field id="company" label="Company" colSpan="md:col-span-2" />
                <Field
                    id="email"
                    label="Email"
                    type="email"
                    required
                    value={email}
                    onChange={setEmail}
                    hint={emailHint ?? "e.g. name@example.com"}
                    status={emailStatus}
                />
                <Field
                    id="confirmEmail"
                    label="Confirm Email"
                    type="email"
                    value={confirmEmail}
                    onChange={setConfirmEmail}
                    hint={confirmHint}
                    status={confirmStatus}
                />
                <Field id="phone" label="Phone" type="tel" />
                <CustomSelect
                    id="typeOfPartner"
                    label="Type of partner"
                    options={PARTNER_TYPES}
                    required
                    value={typeOfPartner}
                    onChange={setTypeOfPartner}
                    info="How you relate to Patrik: Surfshop / Partner if you sell our products, Team or Promo Rider if sponsored, Direct customer if you bought it for personal use."
                />
                <AddressAutocomplete
                    id="address"
                    label="Address"
                    required
                    colSpan="md:col-span-2"
                    onCountryChange={(name) => {
                        const lower = name.toLowerCase();
                        const match = COUNTRIES.find((c) => c.toLowerCase() === lower)
                            ?? COUNTRIES.find((c) => c.toLowerCase().includes(lower) || lower.includes(c.toLowerCase()));
                        if (match) setCountryOfPurchase(match);
                    }}
                />
            </div>

            <SectionHeading>Purchase Details</SectionHeading>
            <div className="grid gap-x-10 gap-y-2 md:grid-cols-2">
                <Field
                    id="invoiceNumber"
                    label="Invoice number"
                    required
                    info="The reference number printed on your receipt or invoice from the shop where you bought the product."
                />
                <DatePicker
                    id="dateOfPurchase"
                    label="Date of purchase"
                    required
                    value={purchaseDate}
                    onChange={(d) => {
                        setPurchaseDate(d);
                        if (failureDate && d && failureDate < d) setFailureDate(null);
                    }}
                    max={today}
                />
                <Field
                    id="invoiceIssuedBy"
                    label="Invoice issued by (shop/partner etc.)"
                    required
                    colSpan="md:col-span-2"
                    info="The shop, dealer, or partner whose name is on the invoice — not Patrik directly, unless you bought it from us."
                />
                <CustomSelect
                    id="countryOfPurchase"
                    label="Country of purchase"
                    options={COUNTRIES}
                    required
                    searchable
                    colSpan="md:col-span-2"
                    value={countryOfPurchase}
                    onChange={setCountryOfPurchase}
                />
            </div>

            <SectionHeading>Product Information</SectionHeading>
            <div className="grid items-start gap-x-10 gap-y-2 md:grid-cols-2">
                <input type="hidden" name="sku" value={sku} readOnly />
                <input type="hidden" name="ean" value={ean} readOnly />
                <ProductNameAutocomplete
                    id="productName"
                    label="Official product name"
                    required
                    colSpan="md:col-span-2"
                    onCategoryChange={setProductCategory}
                    onProductSelect={(d) => {
                        setSku(d.sku);
                        setEan(d.ean);
                    }}
                    info="The exact model name as printed on the product or invoice (e.g. F4 73, Quantum 5.0). Start typing — we'll suggest matches."
                />
                <CustomSelect
                    id="productCategory"
                    label="Product category"
                    options={PRODUCT_CATEGORIES}
                    required
                    colSpan="md:col-span-2"
                    value={productCategory}
                    onChange={setProductCategory}
                />
                <div>
                    <Field
                        id="serialNumber"
                        label="Serial number"
                        required
                    />
                    <button
                        type="button"
                        className="mt-2 inline-flex items-center gap-1.5 text-[12px] font-medium text-cyan-3 underline-offset-2 transition-colors hover:text-cyan-2 hover:underline"
                        onClick={(e) => setSerialHelp({ x: e.clientX, y: e.clientY })}
                    >
                        <svg viewBox="0 0 16 16" fill="none" aria-hidden className="h-3.5 w-3.5">
                            <path d="M8 1.5c2.5 0 4.5 2 4.5 4.5 0 3-4.5 8-4.5 8S3.5 9 3.5 6C3.5 3.5 5.5 1.5 8 1.5Z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
                            <circle cx="8" cy="6" r="1.6" stroke="currentColor" strokeWidth="1.3" />
                        </svg>
                        Where&apos;s my serial number?
                    </button>
                </div>
                <DatePicker
                    id="dateOfFailure"
                    label="Date of product failure"
                    required
                    value={failureDate}
                    onChange={setFailureDate}
                    min={purchaseDate ?? undefined}
                    max={today}
                    info="The day you first noticed the defect or the product stopped working as it should — not when you bought it."
                />
                <Field
                    id="daysOfUse"
                    label="Approximate days of use"
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    required
                    colSpan="md:col-span-2"
                    value={daysOfUse}
                    onChange={(v) => setDaysOfUse(v.replace(/[^0-9]/g, ""))}
                    hint={daysOfUseHint}
                    status={daysOfUseStatus}
                    info="A rough estimate is fine — count only days you actually rode the product, not days since purchase. This helps us judge wear vs. defect."
                />

                <div
                    className="field md:col-span-2"
                    data-status={problemOk ? "ok" : undefined}
                >
                    <textarea
                        id="problem"
                        name="problem"
                        placeholder=" "
                        rows={4}
                        autoComplete="off"
                        maxLength={PROBLEM_MAX}
                        value={problem}
                        onChange={(e) => setProblem(e.target.value.slice(0, PROBLEM_MAX))}
                    />
                    <label htmlFor="problem">
                        Please describe the problem in detail
                        <span className="req">*</span>
                    </label>
                    <span className="field-bar" />
                    <InfoTooltip
                        label="Problem description"
                        text="Be specific: what broke, when you noticed it, and the conditions (wind strength, water type, ride duration). The more detail, the faster we can diagnose."
                    />
                    <FieldHint
                        text={`${problemCount} / ${PROBLEM_MAX} characters`}
                        status={problemOk ? "ok" : undefined}
                    />
                </div>
            </div>

            <SectionHeading>Uploads</SectionHeading>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <UploadCard
                    id="uploadInvoice"
                    label="Invoice / proof of purchase"
                    required
                    value={files.invoice}
                    onChange={(f) => setFiles((p) => ({ ...p, invoice: f }))}
                    info="A photo or scan of your receipt / invoice from the shop. PDF or image. The invoice number and date must be readable."
                />
                <UploadCard
                    id="uploadSerial"
                    label="Photo of the serial number"
                    required
                    value={files.serial}
                    onChange={(f) => setFiles((p) => ({ ...p, serial: f }))}
                    info="Sharp, in-focus photo of the serial sticker / engraving on the product. Make sure every character is legible."
                />
                <UploadCard
                    id="uploadFull"
                    label="Full-size product on the defected side"
                    required
                    value={files.full}
                    onChange={(f) => setFiles((p) => ({ ...p, full: f }))}
                    info="Step back and capture the whole product from the side where the defect is — this gives us context for where on the product the issue sits."
                />
                <UploadCard
                    id="uploadCloseup"
                    label="Closeup view of the problem"
                    required
                    value={files.closeup}
                    onChange={(f) => setFiles((p) => ({ ...p, closeup: f }))}
                    info="Zoom in on the defect itself. Good lighting, no shadow over the damaged area. A coin or ruler next to it for scale is helpful."
                />
            </div>

            <div className="mt-4">
                <p className="mb-2 text-[11px] font-medium uppercase tracking-[0.1em] text-mute">
                    Optional
                </p>
                <UploadCard
                    id="uploadExtra"
                    label="Additional photo or video"
                    value={files.extra}
                    onChange={(f) => setFiles((p) => ({ ...p, extra: f }))}
                    info="Optional — add anything else that helps: a video of the problem, another angle, or extra context. Any file type."
                />
            </div>

            <div className="mt-14 border-t border-rule pt-8">
                <p className="section-title" style={{ fontSize: "12px" }}>
                    Data Policy<span className="req">*</span>
                </p>
                <label className="mt-4 flex cursor-pointer items-start gap-3">
                    <input
                        id="dataPolicy"
                        type="checkbox"
                        name="dataPolicy"
                        className="cbx-input sr-only"
                        checked={dataPolicyAccepted}
                        onChange={(e) => setDataPolicyAccepted(e.target.checked)}
                    />
                    <span className="cbx">
                        <svg
                            className="cbx-check"
                            viewBox="0 0 12 12"
                            fill="none"
                            aria-hidden
                        >
                            <path
                                d="M2 6l2.5 2.5L10 3"
                                stroke="currentColor"
                                strokeWidth="1.8"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                            />
                        </svg>
                    </span>
                    <span className="text-[13.5px] leading-relaxed text-ink-2">
                        I agree to the use of my submitted data in order to process my
                        request, as described in the{" "}
                        <a
                            href="/privacy"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-cyan-3 underline-offset-2 hover:underline"
                            onClick={(e) => e.stopPropagation()}
                        >
                            privacy &amp; data policy
                        </a>
                        . Personal information will not be used for marketing or other
                        purposes.
                    </span>
                </label>
            </div>

            <div className="mt-10 flex flex-col items-center gap-4 text-center">
                <button
                    type="submit"
                    className={`btn-send ${!formValid && !submitting ? "is-muted" : ""}`}
                    disabled={submitting}
                    aria-disabled={!formValid || submitting}
                >
                    {submitting ? "Uploading…" : "Submit warranty request"}
                    {!submitting && (
                        <svg
                            viewBox="0 0 20 20"
                            fill="none"
                            className="h-3.5 w-3.5"
                            aria-hidden
                        >
                            <path
                                d="M4 10h12M11 5l5 5-5 5"
                                stroke="currentColor"
                                strokeWidth="1.8"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                            />
                        </svg>
                    )}
                </button>
                {!formValid && attemptedSubmit ? (
                    <p className="text-[12px] text-red-600" role="alert" aria-live="polite">
                        {missingFields().length} required field{missingFields().length === 1 ? "" : "s"} still needed — scrolled to <strong className="font-semibold">{missingFields()[0]?.label}</strong>
                    </p>
                ) : (
                    <p className="text-[12px] text-mute">
                        {formValid || submitting
                            ? <>Fields marked <span className="req">*</span> are required</>
                            : <>Please complete all required fields to submit</>}
                    </p>
                )}
                {submitError && (
                    <p className="text-[13px] text-red-500">{submitError}</p>
                )}
            </div>
        </form>
        {submitting && (
          <SubmittingOverlay stages={stages} submissionId={activeSubmissionId} />
        )}
        {submitSuccess && (
          <SuccessModal
            submissionId={lastSubmissionId}
            onClose={() => setSubmitSuccess(false)}
          />
        )}
        {rateLimited && (
          <RateLimitModal
            limit={rateLimited.limit}
            retryAfterSeconds={rateLimited.retryAfterSeconds}
            onClose={() => setRateLimited(null)}
          />
        )}
        {serialHelp && (
          <SerialHelpModal
            defaultTab={defaultSerialTab(productCategory)}
            origin={serialHelp}
            onClose={() => setSerialHelp(null)}
          />
        )}
      </>
    );
}

function SuccessModal({
    submissionId,
    onClose,
}: {
    submissionId: string | null;
    onClose: () => void;
}) {
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "Escape") onClose();
        };
        document.addEventListener("keydown", onKey);
        const prev = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        return () => {
            document.removeEventListener("keydown", onKey);
            document.body.style.overflow = prev;
        };
    }, [onClose]);

    if (typeof document === "undefined") return null;

    return createPortal(
        <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
            onClick={onClose}
            role="dialog"
            aria-modal="true"
            aria-labelledby="success-modal-title"
        >
            <div
                className="relative w-full max-w-md rounded-xl bg-white p-8 text-center shadow-2xl"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-full bg-green-100 text-green-600">
                    <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        className="h-9 w-9"
                        aria-hidden
                    >
                        <path
                            d="M5 12l5 5 9-11"
                            stroke="currentColor"
                            strokeWidth="2.5"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                        />
                    </svg>
                </div>
                <h3
                    id="success-modal-title"
                    className="font-display text-[22px] font-bold uppercase tracking-[0.18em] text-cyan"
                >
                    Request submitted
                </h3>
                <p className="mt-3 text-[14px] leading-relaxed text-ink-2">
                    Thank you — your warranty request has been received. Our team will
                    reach out if anything else is needed.
                </p>
                <p className="mt-2 text-[13px] text-ink-2">
                    A confirmation email with a copy of your request has been sent to
                    your email address.
                </p>
                {submissionId && (
                    <p className="mt-4 text-[11px] text-mute">
                        Reference:{" "}
                        <code className="font-mono text-[11px]">{submissionId}</code>
                    </p>
                )}
                <button
                    type="button"
                    className="btn-send mt-6"
                    onClick={() => {
                        if (submissionId) {
                            // A full page load on purpose: it leaves the form and its files behind.
                            // eslint-disable-next-line @next/next/no-location-assign-relative-destination
                            window.location.href = `/warranty/${encodeURIComponent(submissionId)}`;
                            return;
                        }
                        onClose();
                    }}
                >
                    {submissionId ? "View your receipt" : "Close"}
                </button>
            </div>
        </div>,
        document.body,
    );
}
