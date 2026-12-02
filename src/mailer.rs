//! Administrator emails: one configured address hears about the events
//! that need a human (or at least a human's attention).
//!
//! Three events earn an email - the ones where silence costs something:
//!
//! - a new account registered and **awaits activation** (the admin must
//!   act - the account cannot sign in before that),
//! - the blob scrub **found damaged content** (integrity), and
//! - a **database backup failed** (durability).
//!
//! Everything here is best-effort by construction: a dead SMTP relay
//! must never fail a registration or hide a scrub verdict from the
//! journal - the log stays the source of truth, the email is the tap on
//! the shoulder. TLS is rustls (webpki-roots) because the release is a
//! static musl binary and OpenSSL would not be.
//!
//! Unconfigured (`FXCLOUD_ADMIN_EMAIL` + `FXCLOUD_SMTP_HOST` unset) the
//! feature is off and nothing is attempted.

use std::sync::Arc;

use lettre::message::Mailbox;
use lettre::transport::smtp::authentication::Credentials;
use lettre::transport::smtp::client::{Tls, TlsParameters};
use lettre::transport::smtp::AsyncSmtpTransport;
use lettre::{AsyncTransport, Message, Tokio1Executor};

use crate::config::{Config, SmtpTls};

type Transport = AsyncSmtpTransport<Tokio1Executor>;

/// The configured sender, recipients and the transport that reaches
/// them - built once at startup, shared with the request handlers and
/// the background tasks.
pub struct Mailer {
    from: Mailbox,
    to: Vec<Mailbox>,
    transport: Transport,
    /// The instance's own address, named in every mail so an admin who
    /// runs several knows which one is talking.
    instance: String,
}

impl Mailer {
    /// The mailer the configuration describes, or `None` when the
    /// feature is off (no recipients or no relay). A configured-but-
    /// unusable SMTP block is a startup error, not a silent gap: the
    /// admin mail exists exactly for the cases where "it would have
    /// told me" matters.
    pub fn from_config(config: &Config) -> anyhow::Result<Option<Arc<Self>>> {
        let (Some(host), false) = (config.smtp_host.as_deref(), config.admin_email.is_empty())
        else {
            return Ok(None);
        };
        let from: Mailbox = config
            .mail_from
            .parse()
            .map_err(|e| anyhow::anyhow!("FXCLOUD_MAIL_FROM is not a usable address: {e}"))?;
        let to = config
            .admin_email
            .iter()
            .map(|a| {
                a.parse()
                    .map_err(|e| anyhow::anyhow!("FXCLOUD_ADMIN_EMAIL address {a:?}: {e}"))
            })
            .collect::<anyhow::Result<Vec<Mailbox>>>()?;
        let mut builder = AsyncSmtpTransport::<Tokio1Executor>::builder_dangerous(host)
            .port(config.smtp_port)
            .tls(tls_mode(config.smtp_tls, host)?);
        if let Some(user) = config.smtp_user.as_deref() {
            let pass = config.smtp_pass.clone().unwrap_or_default();
            builder = builder.credentials(Credentials::new(user.to_string(), pass));
        }
        let instance = match config.webauthn_origin.as_deref() {
            Some(origin) => origin.to_string(),
            None => format!("{}:{}", config.bind, config.port),
        };
        Ok(Some(Arc::new(Self {
            from,
            to,
            transport: builder.build(),
            instance,
        })))
    }

    /// One plain-text mail to every configured recipient. Best-effort:
    /// failures are logged and swallowed - the caller's own outcome
    /// (a registration answered, a scrub verdict logged) never depends
    /// on the relay being reachable.
    pub async fn notify(&self, subject: &str, body: &str) {
        for rcpt in &self.to {
            self.send_to(rcpt.clone(), subject, body).await;
        }
    }

    /// One plain-text mail to a single address - the account mails
    /// (email verification, later the password reset) where the
    /// recipient is the event's subject, not the configured admin.
    pub async fn notify_address(&self, to: &str, subject: &str, body: &str) {
        let rcpt: Mailbox = match to.parse() {
            Ok(rcpt) => rcpt,
            Err(e) => {
                tracing::warn!(error = %e, to, "admin mail address unparseable");
                return;
            }
        };
        self.send_to(rcpt, subject, body).await;
    }

    async fn send_to(&self, to: Mailbox, subject: &str, body: &str) {
        let mut builder = Message::builder()
            .from(self.from.clone())
            .subject(format!("[fxcloud] {subject}"));
        builder = builder.to(to);
        let text = format!("{body}\n\n-- \ninstance: {}\n", self.instance);
        let message = match builder.body(text) {
            Ok(m) => m,
            Err(e) => {
                tracing::warn!(error = %e, "admin mail could not be built");
                return;
            }
        };
        match self.transport.send(message).await {
            Ok(_) => tracing::info!(subject, "admin mail sent"),
            Err(e) => tracing::warn!(error = %e, subject, "admin mail could not be sent"),
        }
    }
}

/// The TLS handshake the configured mode implies: implicit TLS (465),
/// STARTTLS after the greeting (587, the default) or a plain hop for
/// the local relay case (`none` - a relay on loopback or a socket).
fn tls_mode(mode: SmtpTls, host: &str) -> anyhow::Result<Tls> {
    let parameters = || {
        TlsParameters::new(host.to_string())
            .map_err(|e| anyhow::anyhow!("TLS for SMTP host {host:?}: {e}"))
    };
    Ok(match mode {
        SmtpTls::Implicit => Tls::Wrapper(parameters()?),
        SmtpTls::Starttls => Tls::Required(parameters()?),
        SmtpTls::None => Tls::None,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tls_modes_map_to_lettre() {
        assert!(matches!(
            tls_mode(SmtpTls::Implicit, "mail.example.com").unwrap(),
            Tls::Wrapper(_)
        ));
        assert!(matches!(
            tls_mode(SmtpTls::Starttls, "mail.example.com").unwrap(),
            Tls::Required(_)
        ));
        assert!(matches!(
            tls_mode(SmtpTls::None, "mail.example.com").unwrap(),
            Tls::None
        ));
    }
}
