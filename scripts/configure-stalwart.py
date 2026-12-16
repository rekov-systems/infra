#!/usr/bin/env python3
"""Bootstrap Stalwart and install Bulwark Lite without an interactive login."""

import base64
import json
import os
import socket
import ssl
import sys
import time
import urllib.parse
import urllib.error
import urllib.request

HOSTNAME = "mail.rekov.co"
DOMAIN = "rekov.co"
RECOVERY_USER = "recoveryadmin"
BASE = os.environ.get("STALWART_LOCAL_URL", "https://127.0.0.1")
BOOTSTRAP_BASE = os.environ.get("STALWART_BOOTSTRAP_URL", "http://127.0.0.1:8080")
CHALLENGE_TYPE = os.environ.get("STALWART_CHALLENGE_TYPE", "TlsAlpn01")
CONTEXT = ["urn:ietf:params:jmap:core", "urn:stalwart:jmap"]
CERTIFICATE_HOSTS = {
    "mail.rekov.co",
    "autoconfig.rekov.co",
    "autodiscover.rekov.co",
    "mta-sts.rekov.co",
    "ua-auto-config.rekov.co",
}


def request(method_calls, username, password, base=BASE):
    body = json.dumps({"using": CONTEXT, "methodCalls": method_calls}).encode()
    token = base64.b64encode(f"{username}:{password}".encode()).decode()
    req = urllib.request.Request(
        f"{base}/jmap/", data=body, method="POST",
        headers={"Authorization": f"Basic {token}", "Content-Type": "application/json", "Host": HOSTNAME},
    )
    try:
        with urllib.request.urlopen(req, context=ssl._create_unverified_context(), timeout=20) as res:
            data = json.loads(res.read())
    except Exception as exc:
        raise RuntimeError(f"Stalwart JMAP request failed: {exc}") from exc
    for name, args, _tag in data.get("methodResponses", []):
        if name == "error" or args.get("notUpdated") or args.get("notCreated"):
            raise RuntimeError(f"Stalwart rejected {name}: {json.dumps(args)}")
    return data.get("methodResponses", [])


def wait_for(url, seconds=20):
    end = time.time() + seconds
    last_error = "no response"
    while time.time() < end:
        try:
            req = urllib.request.Request(url, headers={"Host": HOSTNAME})
            with urllib.request.urlopen(req, context=ssl._create_unverified_context(), timeout=3):
                return
        except urllib.error.HTTPError as exc:
            last_error = f"HTTP {exc.code}"
            time.sleep(2)
        except Exception as exc:
            last_error = str(exc)
            time.sleep(3)
    raise RuntimeError(f"Timed out waiting for {url} ({last_error})")


def wait_for_certificate(seconds=180):
    parsed_base = urllib.parse.urlsplit(BASE)
    certificate_port = parsed_base.port or (443 if parsed_base.scheme == "https" else 80)
    end = time.time() + seconds
    last_error = "no response"
    while time.time() < end:
        try:
            context = ssl.create_default_context()
            with socket.create_connection(("127.0.0.1", certificate_port), timeout=5) as sock:
                with context.wrap_socket(sock, server_hostname=HOSTNAME) as tls:
                    names = {value for kind, value in tls.getpeercert().get("subjectAltName", []) if kind == "DNS"}
                    if CERTIFICATE_HOSTS.issubset(names):
                        print("Valid TLS certificate confirmed for mail and automatic mail configuration hosts.")
                        return
            last_error = "certificate is missing one or more mail configuration hostnames"
        except Exception as exc:
            last_error = str(exc)
        time.sleep(5)
    raise RuntimeError(f"Timed out waiting for a valid TLS certificate for {HOSTNAME}: {last_error}")


def verify_routes():
    expected = {
        "/": "/webmail/",
        "/admin": "/admin/",
        "/account": "/account/",
        "/webmail": "/webmail/",
    }
    for path, expected_path in expected.items():
        req = urllib.request.Request(f"{BASE}{path}", headers={"Host": HOSTNAME})
        with urllib.request.urlopen(req, context=ssl._create_unverified_context(), timeout=10) as response:
            actual_path = urllib.parse.urlsplit(response.geturl()).path
        if actual_path != expected_path:
            raise RuntimeError(f"URL {path} ended at {actual_path}; expected {expected_path}")
    for path in ("/webmail/", "/admin/", "/account/"):
        wait_for(f"{BASE}{path}")
    print("Verified webmail root and canonical admin/account/webmail routes.")


def wait_for_dns_txt(name, expected, seconds=360):
    url = "https://cloudflare-dns.com/dns-query?" + urllib.parse.urlencode({"name": name, "type": "TXT"})
    end = time.time() + seconds
    last_value = "no TXT answer"
    while time.time() < end:
        try:
            req = urllib.request.Request(url, headers={"Accept": "application/dns-json"})
            with urllib.request.urlopen(req, timeout=10) as response:
                answers = json.loads(response.read()).get("Answer", [])
            values = [record.get("data", "") for record in answers if record.get("type") == 16]
            if any(expected in value for value in values):
                return
            last_value = "; ".join(values) or "no TXT answer"
        except Exception as exc:
            last_value = str(exc)
        time.sleep(5)
    raise RuntimeError(f"Timed out waiting for {name} TXT value containing {expected!r}: {last_value}")


def ensure_submission_listener(password):
    """Enable authenticated SMTP submission with STARTTLS on port 587."""
    responses = request([[
        "x:NetworkListener/query", {}, "submission-listeners"
    ]], RECOVERY_USER, password)
    listener_ids = []
    for name, args, _tag in responses:
        if name == "x:NetworkListener/query":
            listener_ids = args.get("ids", [])

    listeners = []
    if listener_ids:
        responses = request([[
            "x:NetworkListener/get", {"ids": listener_ids}, "get-listeners"
        ]], RECOVERY_USER, password)
        for name, args, _tag in responses:
            if name == "x:NetworkListener/get":
                listeners = args.get("list", [])

    submission = next((
        listener for listener in listeners
        if "[::]:587" in listener.get("bind", {})
        or "0.0.0.0:587" in listener.get("bind", {})
        or "127.0.0.1:587" in listener.get("bind", {})
    ), None)
    config = {
        "bind": {"[::]:587": True},
        "protocol": "smtp",
        "implicitTls": False,
        "useTls": True,
        "tlsClientAuth": {"@type": "Disabled"},
        "overrideProxyTrustedNetworks": {},
        "tlsDisableCipherSuites": {},
        "tlsDisableProtocols": {},
    }
    if submission:
        request([[
            "x:NetworkListener/set",
            {"update": {submission["id"]: config}},
            "update-submission-listener",
        ]], RECOVERY_USER, password)
        print("Configured the existing SMTP submission listener on port 587.")
    else:
        request([[
            "x:NetworkListener/set",
            {"create": {"rekovSubmission587": {
                **config,
                "name": "Rekov SMTP Submission 587",
            }}},
            "create-submission-listener",
        ]], RECOVERY_USER, password)
        print("Created the SMTP submission listener on port 587.")
    request([[
        "x:Action/set",
        {"create": {"reloadSubmissionListener": {"@type": "ReloadSettings"}}},
        "reload-submission-listener",
    ]], RECOVERY_USER, password)
    print("Reloaded Stalwart settings for authenticated STARTTLS submission.")


def bootstrap(password):
    wait_for(f"{BOOTSTRAP_BASE}/healthz/live")
    payload = {
        "defaultHostname": HOSTNAME,
        "defaultDomain": DOMAIN,
        "requestTlsCertificate": True,
        "generateDkimKeys": True,
        "dnsServer": {"@type": "Manual"},
    }
    request([["x:Bootstrap/set", {"update": {"singleton": payload}}, "bootstrap"]], RECOVERY_USER, password, BOOTSTRAP_BASE)


def provision(password):
    wait_for(f"{BASE}/healthz/live")
    ensure_submission_listener(password)
    responses = request([["x:Domain/query", {"filter": {"name": DOMAIN}}, "domains"]], RECOVERY_USER, password)
    domain_ids = []
    for name, args, _tag in responses:
        if name == "x:Domain/query":
            domain_ids = args.get("ids", [])
    if not domain_ids:
        raise RuntimeError(f"The Stalwart domain {DOMAIN} was not found")
    domain_id = domain_ids[0]

    responses = request([["x:AcmeProvider/query", {}, "acme-providers"]], RECOVERY_USER, password)
    provider_ids = []
    for name, args, _tag in responses:
        if name == "x:AcmeProvider/query":
            provider_ids = args.get("ids", [])
    providers = []
    if provider_ids:
        responses = request([["x:AcmeProvider/get", {"ids": provider_ids}, "get-acme-providers"]], RECOVERY_USER, password)
        for name, args, _tag in responses:
            if name == "x:AcmeProvider/get":
                providers = args.get("list", [])
    provider = next((item for item in providers if item.get("description") == "Rekov Let's Encrypt"), None)
    if provider is None:
        responses = request([["x:AcmeProvider/set", {"create": {"rekovLetsEncrypt": {
            "description": "Rekov Let's Encrypt",
            "contact": {"ops@rekov.co": True},
            "challengeType": CHALLENGE_TYPE,
        }}}, "create-acme-provider"]], RECOVERY_USER, password)
        for name, args, _tag in responses:
            if name == "x:AcmeProvider/set":
                provider_id = args.get("created", {}).get("rekovLetsEncrypt", {}).get("id")
                if provider_id:
                    provider = {"id": provider_id}
        if provider is None:
            raise RuntimeError("Stalwart did not return the Let's Encrypt provider id")
    request([["x:AcmeProvider/set", {"update": {provider["id"]: {
        "challengeType": CHALLENGE_TYPE,
    }}}, "set-acme-challenge"]], RECOVERY_USER, password)
    # Keep the account's everyday URL useful: bare mail.rekov.co opens Bulwark.
    request([["x:Http/set", {"update": {"singleton": {
        "redirectRoot": "/webmail/",
    }}}, "set-webmail-root"]], RECOVERY_USER, password)
    request([["x:Action/set", {"create": {"reloadHttpSettings": {
        "@type": "ReloadSettings",
    }}}, "reload-http-settings"]], RECOVERY_USER, password)
    print("Configured the hostname root to open Bulwark at /webmail/.")

    cloudflare_token = os.environ.get("CLOUDFLARE_API_TOKEN", "")
    if len(cloudflare_token) < 20:
        raise RuntimeError("CLOUDFLARE_API_TOKEN is required to enable automatic Rekov DNS management")
    responses = request([["x:DnsServer/query", {}, "dns-servers"]], RECOVERY_USER, password)
    dns_server_ids = []
    for name, args, _tag in responses:
        if name == "x:DnsServer/query":
            dns_server_ids = args.get("ids", [])
    dns_servers = []
    if dns_server_ids:
        responses = request([["x:DnsServer/get", {"ids": dns_server_ids}, "get-dns-servers"]], RECOVERY_USER, password)
        for name, args, _tag in responses:
            if name == "x:DnsServer/get":
                dns_servers = args.get("list", [])
    dns_server = next((item for item in dns_servers if item.get("description") == "Rekov Cloudflare DNS"), None)
    provider_config = {
        "@type": "Cloudflare",
        "description": "Rekov Cloudflare DNS",
        "secret": {"@type": "Value", "secret": cloudflare_token},
    }
    if dns_server:
        dns_server_id = dns_server["id"]
        request([["x:DnsServer/set", {"update": {dns_server_id: provider_config}}, "update-dns-provider"]], RECOVERY_USER, password)
    else:
        responses = request([["x:DnsServer/set", {"create": {"rekovCloudflare": provider_config}}, "create-dns-provider"]], RECOVERY_USER, password)
        dns_server_id = None
        for name, args, _tag in responses:
            if name == "x:DnsServer/set":
                dns_server_id = args.get("created", {}).get("rekovCloudflare", {}).get("id")
        if not dns_server_id:
            raise RuntimeError("Stalwart did not return the Cloudflare DNS provider id")
    request([["x:Domain/set", {"update": {domain_id: {
        "reportAddressUri": "mailto:ops@rekov.co",
        "dnsManagement": {
            "@type": "Automatic",
            "dnsServerId": dns_server_id,
            "publishRecords": {
                "autoConfig": True,
                "autoConfigLegacy": True,
                "autoDiscover": True,
                "caa": True,
                "dkim": True,
                "dmarc": True,
                "mtaSts": True,
                "mx": True,
                "spf": True,
                "srv": True,
                "tlsRpt": True,
            },
        },
    }}}, "enable-automatic-dns"]], RECOVERY_USER, password)
    print("Enabled Stalwart automatic Cloudflare DNS management for Rekov Systems.")

    request([["x:Domain/set", {"update": {domain_id: {
        "certificateManagement": {
            "@type": "Automatic",
            "acmeProviderId": provider["id"],
            "subjectAlternativeNames": {
                "mail": True,
                "autoconfig": True,
                "autodiscover": True,
                "mta-sts": True,
                "ua-auto-config": True,
            },
        },
    }}}, "enable-acme-certificate"]], RECOVERY_USER, password)
    print("Enabled automatic Let's Encrypt TLS for mail and mail-configuration hostnames.")

    dns_record_types = {
        "autoConfig": True,
        "autoConfigLegacy": True,
        "autoDiscover": True,
        "caa": True,
        "dkim": True,
        "dmarc": True,
        "mtaSts": True,
        "mx": True,
        "spf": True,
        "srv": True,
        "tlsRpt": True,
    }
    request([["x:Task/set", {"create": {"refreshRekovDns": {
        "@type": "DnsManagement",
        "domainId": domain_id,
        "updateRecords": dns_record_types,
    }}}, "refresh-rekov-dns"]], RECOVERY_USER, password)
    print("Queued a DNS refresh for all configured mail records.")

    responses = request([["x:Account/query", {"filter": {"name": "ops", "domainId": domain_id}}, "ops-query"]], RECOVERY_USER, password)
    ops_ids = []
    for name, args, _tag in responses:
        if name == "x:Account/query":
            ops_ids = args.get("ids", [])
    if ops_ids:
        request([["x:Account/set", {"update": {ops_ids[0]: {"credentials/0/secret": password, "roles": {"@type": "Admin"}}}}, "update-ops"]], RECOVERY_USER, password)
    else:
        responses = request([["x:Account/set", {"create": {"opsAdmin": {
            "@type": "User",
            "name": "ops",
            "domainId": domain_id,
            "credentials": {},
            "memberGroupIds": {},
            "roles": {"@type": "Admin"},
            "permissions": {"@type": "Inherit"},
            "quotas": {},
            "aliases": {},
            "encryptionAtRest": {"@type": "Disabled"},
        }}}, "create-ops"]], RECOVERY_USER, password)
        created_id = None
        for name, args, _tag in responses:
            if name == "x:Account/set":
                created_id = args.get("created", {}).get("opsAdmin", {}).get("id")
        if not created_id:
            raise RuntimeError("Stalwart did not return the newly created ops account id")
        request([["x:Account/set", {"update": {created_id: {
            "credentials/0": {"@type": "Password", "secret": password},
        }}}, "set-ops-password"]], RECOVERY_USER, password)

    # Stalwart's bootstrap creates admin@rekov.co. Replace it with the requested
    # normal service identity after ops exists and has full admin permissions.
    responses = request([["x:Account/query", {"filter": {"name": "admin", "domainId": domain_id}}, "bootstrap-admin"]], RECOVERY_USER, password)
    bootstrap_admin_ids = []
    for name, args, _tag in responses:
        if name == "x:Account/query":
            bootstrap_admin_ids = [account_id for account_id in args.get("ids", []) if account_id not in ops_ids]
    if bootstrap_admin_ids:
        request([["x:Account/set", {"destroy": bootstrap_admin_ids}, "remove-bootstrap-admin"]], RECOVERY_USER, password)

    responses = request([["x:Application/query", {}, "apps"]], RECOVERY_USER, password)
    app_ids = []
    for name, args, _tag in responses:
        if name == "x:Application/query":
            app_ids = args.get("ids", [])
    existing_app = None
    if app_ids:
        responses = request([["x:Application/get", {"ids": app_ids}, "get-apps"]], RECOVERY_USER, password)
        for name, args, _tag in responses:
            if name == "x:Application/get":
                apps = args.get("list", [])
                print("Registered web applications: " + json.dumps([
                    {key: app.get(key) for key in ("id", "description", "resourceUrl", "urlPrefix", "enabled")}
                    for app in apps
                ], sort_keys=True))
                existing_app = next((app for app in apps if app.get("description") == "Bulwark Lite"), None)
    resource_url = f"https://github.com/bulwarkmail/webmail/releases/download/{os.environ.get('BULWARK_LITE_VERSION', '1.22.1')}/bulwark-lite-stalwart.zip"
    if existing_app:
        if existing_app.get("resourceUrl") != resource_url:
            request([["x:Application/set", {"update": {existing_app["id"]: {
                "resourceUrl": resource_url,
                "urlPrefix": {"/webmail": True},
            }}}, "update-webmail"]], RECOVERY_USER, password)
    else:
        request([["x:Application/set", {"create": {"bulwarkLite": {
            "description": "Bulwark Lite",
            "resourceUrl": resource_url,
            "urlPrefix": {"/webmail": True},
        }}}, "install-lite"]], RECOVERY_USER, password)
    responses = request([["x:Action/set", {"create": {"updateApps": {"@type": "UpdateApps"}}}, "update-apps"]], RECOVERY_USER, password)
    for name, args, _tag in responses:
        if name == "x:Action/set":
            print("UpdateApps result: " + json.dumps(args, sort_keys=True))
    wait_for(f"{BASE}/webmail/")
    wait_for_certificate(seconds=360)
    verify_routes()
    wait_for_dns_txt("_dmarc.rekov.co", "rua=mailto:ops@rekov.co")
    print("Verified DMARC reporting is delivered to ops@rekov.co.")
    responses = request([["x:Domain/get", {"ids": domain_ids, "properties": ["name", "dnsZoneFile"]}, "dns"]], RECOVERY_USER, password)
    for name, args, _tag in responses:
        if name == "x:Domain/get":
            for domain in args.get("list", []):
                if domain.get("name") == DOMAIN:
                    zone_file = domain.get("dnsZoneFile", "")
                    if zone_file:
                        path = os.environ.get("STALWART_DNS_ZONE_FILE", "/opt/rekov/stalwart/dns-zone-file.txt")
                        with open(path, "w", encoding="utf-8") as output:
                            output.write(zone_file)
                    print("Stalwart DNS zone records are managed automatically through Cloudflare.")


def main():
    if len(sys.argv) != 2 or sys.argv[1] not in {"bootstrap", "provision"}:
        raise SystemExit("usage: configure-stalwart.py bootstrap|provision")
    password = os.environ.get("STALWART_ADMIN_PASSWORD", "")
    if len(password) < 16:
        raise SystemExit("STALWART_ADMIN_PASSWORD must contain at least 16 characters")
    if sys.argv[1] == "bootstrap":
        bootstrap(password)
    else:
        provision(password)
    print(f"Stalwart {sys.argv[1]} completed.")


if __name__ == "__main__":
    main()
