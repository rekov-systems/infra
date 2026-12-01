#!/usr/bin/env python3
"""Bootstrap Stalwart and install Bulwark Lite without an interactive login."""

import base64
import json
import os
import socket
import ssl
import sys
import time
import urllib.error
import urllib.request

HOSTNAME = "mail.rekov.co"
DOMAIN = "rekov.co"
RECOVERY_USER = "recoveryadmin"
BASE = "https://127.0.0.1"
CONTEXT = ["urn:ietf:params:jmap:core", "urn:stalwart:jmap"]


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
    end = time.time() + seconds
    last_error = "no response"
    while time.time() < end:
        try:
            context = ssl.create_default_context()
            with socket.create_connection(("127.0.0.1", 443), timeout=5) as sock:
                with context.wrap_socket(sock, server_hostname=HOSTNAME) as tls:
                    names = {value for kind, value in tls.getpeercert().get("subjectAltName", []) if kind == "DNS"}
                    if HOSTNAME in names:
                        print("Valid TLS certificate confirmed for mail.rekov.co.")
                        return
                    last_error = f"certificate does not cover {HOSTNAME}"
        except Exception as exc:
            last_error = str(exc)
        time.sleep(5)
    raise RuntimeError(f"Timed out waiting for a valid TLS certificate for {HOSTNAME}: {last_error}")


def bootstrap(password):
    wait_for("http://127.0.0.1:8080/healthz/live")
    payload = {
        "defaultHostname": HOSTNAME,
        "defaultDomain": DOMAIN,
        "requestTlsCertificate": True,
        "generateDkimKeys": True,
        "dnsServer": {"@type": "Manual"},
    }
    request([["x:Bootstrap/set", {"update": {"singleton": payload}}, "bootstrap"]], RECOVERY_USER, password, "http://127.0.0.1:8080")


def provision(password):
    wait_for(f"{BASE}/healthz/live")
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
            "challengeType": "TlsAlpn01",
        }}}, "create-acme-provider"]], RECOVERY_USER, password)
        for name, args, _tag in responses:
            if name == "x:AcmeProvider/set":
                provider_id = args.get("created", {}).get("rekovLetsEncrypt", {}).get("id")
                if provider_id:
                    provider = {"id": provider_id}
        if provider is None:
            raise RuntimeError("Stalwart did not return the Let's Encrypt provider id")
    request([["x:AcmeProvider/set", {"update": {provider["id"]: {
        "challengeType": "TlsAlpn01",
    }}}, "set-acme-challenge"]], RECOVERY_USER, password)
    request([["x:Domain/set", {"update": {domain_id: {
        "certificateManagement": {
            "@type": "Automatic",
            "acmeProviderId": provider["id"],
            "subjectAlternativeNames": {"mail": True},
        },
    }}}, "enable-acme-certificate"]], RECOVERY_USER, password)
    print("Enabled automatic Let's Encrypt TLS for mail.rekov.co.")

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
    wait_for_certificate()
    responses = request([["x:Domain/get", {"ids": domain_ids, "properties": ["name", "dnsZoneFile"]}, "dns"]], RECOVERY_USER, password)
    for name, args, _tag in responses:
        if name == "x:Domain/get":
            for domain in args.get("list", []):
                if domain.get("name") == DOMAIN:
                    print("DNS records to enter at the DNS provider:\n" + domain.get("dnsZoneFile", ""))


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
