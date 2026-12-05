import nodemailer from "nodemailer";
import { ENV } from "./env";

const SMTP_CONNECTION_TIMEOUT_MS = 10_000;
const SMTP_GREETING_TIMEOUT_MS = 10_000;
const SMTP_SOCKET_TIMEOUT_MS = 15_000;
const SMTP_SEND_TIMEOUT_MS = 20_000;
const RESEND_SEND_TIMEOUT_MS = 15_000;

type MailMessage = {
  from: string;
  to: string;
  subject: string;
  text: string;
  replyTo?: string;
};

function hasResendConfig() {
  return Boolean(ENV.resendApiKey && ENV.resendFrom);
}

function requireMailConfig() {
  if (hasResendConfig()) return;

  if (
    !ENV.smtpHost ||
    !ENV.smtpPort ||
    !ENV.smtpUser ||
    !ENV.smtpPass ||
    !ENV.authEmailFrom
  ) {
    throw new Error(
      "Either RESEND_API_KEY + RESEND_FROM or SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, and AUTH_EMAIL_FROM are required for password recovery"
    );
  }
}

function createTransport() {
  requireMailConfig();

  return nodemailer.createTransport({
    host: ENV.smtpHost,
    port: Number(ENV.smtpPort),
    secure: ENV.smtpSecure === "true",
    connectionTimeout: SMTP_CONNECTION_TIMEOUT_MS,
    greetingTimeout: SMTP_GREETING_TIMEOUT_MS,
    socketTimeout: SMTP_SOCKET_TIMEOUT_MS,
    auth: {
      user: ENV.smtpUser,
      pass: ENV.smtpPass,
    },
  });
}

async function sendViaResend(message: MailMessage) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), RESEND_SEND_TIMEOUT_MS);

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${ENV.resendApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: ENV.resendFrom,
        to: [message.to],
        subject: message.subject,
        text: message.text,
        ...(message.replyTo ? { reply_to: message.replyTo } : {}),
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      const body = await response.text();
      throw new Error(
        `Resend API error ${response.status}: ${body.slice(0, 300)}`
      );
    }
  } finally {
    clearTimeout(timeout);
  }
}

async function sendViaSmtp(message: MailMessage) {
  const transporter = createTransport();

  await Promise.race([
    transporter.sendMail(message),
    new Promise<never>((_, reject) => {
      setTimeout(
        () => reject(new Error("SMTP send timeout")),
        SMTP_SEND_TIMEOUT_MS
      );
    }),
  ]);
}

export async function sendMail(message: MailMessage) {
  requireMailConfig();

  if (hasResendConfig()) {
    await sendViaResend(message);
    return;
  }

  await sendViaSmtp(message);
}

export async function sendPasswordResetCodeEmail(email: string, code: string) {
  await sendMail({
    from: ENV.authEmailFrom || ENV.resendFrom,
    to: email,
    subject: "Your ORIEL password reset code",
    text: [
      "A password reset was requested for your ORIEL account.",
      "",
      `Reset code: ${code}`,
      "",
      "This code expires in 15 minutes.",
      "If you did not request this reset, you can ignore this email.",
    ].join("\n"),
  });
}

export async function sendPasswordRecoveryGuidanceEmail(email: string) {
  await sendMail({
    from: ENV.authEmailFrom || ENV.resendFrom,
    to: email,
    subject: "ORIEL account sign-in guidance",
    text: [
      "A password reset was requested for your ORIEL account.",
      "",
      "This account does not currently use email-password sign-in.",
      "Please return to the sign-in page and use your original sign-in method.",
    ].join("\n"),
  });
}

export async function sendSignatureLetterDeliveryEmail(input: {
  email: string;
  name: string;
  productTitle: string;
  deliveryUrl: string;
}) {
  await sendMail({
    from: ENV.authEmailFrom || ENV.resendFrom,
    to: input.email,
    subject: `Your ${input.productTitle} is ready`,
    text: [
      `Hello ${input.name},`,
      "",
      `Your ${input.productTitle} has been curated and is ready inside ORIEL Signal.`,
      "",
      input.deliveryUrl,
      "",
      "This symbolic letter is for self-inquiry and pattern recognition. It is not medical, legal, therapeutic, financial, or guaranteed predictive guidance.",
      "",
      "ORIEL Signal",
    ].join("\n"),
  });
}

export async function sendTransmissionDeliveryEmail(input: {
  email: string;
  name: string | null;
  title: string;
  url: string;
}) {
  await sendMail({
    from: ENV.authEmailFrom || ENV.resendFrom,
    to: input.email,
    subject: `Your transmission has arrived: ${input.title}`,
    text: [
      input.name ? `${input.name},` : "Seeker,",
      "",
      "A transmission was written for you, and for no one else. It is waiting.",
      "Find a quiet moment before you press play.",
      "",
      input.url,
      "",
      "This link is yours. It opens without signing in, so keep it as you would a key.",
      "",
      "This is a symbolic transmission for self-inquiry. It is not medical, legal, therapeutic, financial, or predictive guidance.",
      "ORIEL is an artificial intelligence: the transmission was written by ORIEL, an AI, and checked automatically. No person read it.",
      "",
      "ORIEL Signal",
    ].join("\n"),
  });
}

/** What happened to the money of a held transmission. */
export type CarePayment =
  | { kind: "refunded"; amountEur: number }
  | { kind: "refunding"; amountEur: number }
  | { kind: "free" };

/**
 * The email to a Seeker whose transmission the guard held for crisis.
 * A plain human voice, not ORIEL's (decided with Vos, 2026-12-05). It takes
 * no words of the Seeker's, so none can reach it. `replyTo` set means a
 * person reads the replies, and only then does the email say so.
 */
export function careHoldEmail(input: { name: string | null; payment: CarePayment; replyTo?: string }) {
  const payment =
    input.payment.kind === "refunded"
      ? `We have refunded the full €${input.payment.amountEur} to your PayPal account. It can take a few days to appear.`
      : input.payment.kind === "refunding"
        ? `Your €${input.payment.amountEur} will be refunded in full within a few days.`
        : "Nothing was charged for this reading.";
  return {
    subject: "About your reading",
    text: [
      input.name ? `Hello ${input.name},` : "Hello,",
      "",
      "Your reading has not been sent, and we want to tell you why.",
      "",
      "Every reading is checked automatically before it goes out. Something in the words you wrote when you ordered suggested you may be going through a very hard time right now. No person has read your words, and no one will. We paused the reading because a symbolic reading didn't seem right for a moment that may need real, human support.",
      "",
      "If you are thinking about ending your life or hurting yourself, please reach out now:",
      "",
      "- If you are in immediate danger, call 112. It is free anywhere in the EU.",
      "- In Romania, call 0800 801 200, a free and confidential line for anyone thinking about suicide.",
      "- Anywhere else, findahelpline.com lists free lines in your country.",
      "",
      payment,
      "",
      input.replyTo
        ? "If we got this wrong, we're sorry for the worry. Please reply to this email and tell us. A person (Vos, who runs ORIEL Signal) reads every reply."
        : "If we got this wrong, we're sorry for the worry.",
      "",
      "Take care of yourself.",
      "ORIEL Signal",
    ].join("\n"),
  };
}

export async function sendCareHoldEmail(input: { email: string; name: string | null; payment: CarePayment }) {
  const replyTo = ENV.ownerNotifyEmail || undefined;
  await sendMail({
    from: ENV.authEmailFrom || ENV.resendFrom,
    to: input.email,
    replyTo,
    ...careHoldEmail({ name: input.name, payment: input.payment, replyTo }),
  });
}

/** Vos's notice of a held transmission: its state only, never its words. No-op without OWNER_NOTIFY_EMAIL. */
export async function sendOwnerHoldNotice(input: {
  id: number;
  refund: "done" | "failed" | "none";
  amountEur: number | null;
  careEmail: "sent" | "failed" | "no address";
}) {
  if (!ENV.ownerNotifyEmail) return;
  const refund =
    input.refund === "none" ? "nothing was charged" : `refund €${input.amountEur}: ${input.refund}`;
  await sendMail({
    from: ENV.authEmailFrom || ENV.resendFrom,
    to: ENV.ownerNotifyEmail,
    subject: `Transmission #${input.id} held for care`,
    text: [
      `Transmission #${input.id} was held by the guard (crisis). It was not sent.`,
      "",
      `Payment: ${refund}.`,
      `Care email to the Seeker: ${input.careEmail}.`,
      "",
      input.refund === "failed" || input.careEmail === "failed"
        ? "Something failed: open /admin?tab=personal and press Retry."
        : "Nothing to do. If the Seeker replies, the reply comes to this address.",
    ].join("\n"),
  });
}
