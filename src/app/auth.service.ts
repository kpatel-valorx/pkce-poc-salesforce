import { Injectable, signal } from '@angular/core';
import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';

// Minimal PKCE OAuth 2.0 flow for Salesforce without external libraries
// Standalone service for Angular 17+

export interface TokenResponse {
  access_token: string;
  instance_url: string;
  id?: string;
  issued_at?: string;
  signature?: string;
  token_type?: string;
}

export interface AccountRecord {
  Id: string;
  Name: string;
  Type?: string;
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private clientId = '3MVG9rZjd7MXFdLjHjrbNaCrw2Nu_4JiILeyHg98B1kkY2JeZs3UqdVhk0T2iZzgXXqZtlQniXtpJb.Wt.arn';
  private redirectUri = 'http://localhost:8080/callback'; // Must match the registered callback URL
  private authorizeBase = '/services/oauth2/authorize'; // proxied to login.salesforce.com
  private tokenEndpoint = '/services/oauth2/token'; // proxied to login.salesforce.com

  // State
  accessToken = signal<string | null>(null);
  instanceUrl = signal<string | null>(null);

  constructor(private http: HttpClient) {
    // Hydrate from localStorage on service creation
    const token = localStorage.getItem('sf_access_token');
    const instance = localStorage.getItem('sf_instance_url');
    if (token) this.accessToken.set(token);
    if (instance) this.instanceUrl.set(instance);
  }

  // Generate a high-entropy code_verifier per RFC 7636
  private generateCodeVerifier(length = 64): string {
    const charset = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~';
    const array = new Uint8Array(length);
    crypto.getRandomValues(array);
    let verifier = '';
    for (let i = 0; i < array.length; i++) {
      verifier += charset[array[i] % charset.length];
    }
    return verifier;
  }

  // Base64 URL encode without padding
  private base64UrlEncode(buffer: ArrayBuffer): string {
    const bytes = new Uint8Array(buffer);
    let binary = '';
    for (let i = 0; i < bytes.byteLength; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    const base64 = btoa(binary);
    return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  }

  // Create SHA-256 code_challenge from verifier
  private async createCodeChallenge(verifier: string): Promise<string> {
    const encoder = new TextEncoder();
    const data = encoder.encode(verifier);
    const digest = await crypto.subtle.digest('SHA-256', data);
    return this.base64UrlEncode(digest);
  }

  // Start login: generate verifier, store it, then redirect to Salesforce authorize URL
  async login(): Promise<void> {
    const codeVerifier = this.generateCodeVerifier();
    localStorage.setItem('sf_code_verifier', codeVerifier);

    const codeChallenge = await this.createCodeChallenge(codeVerifier);

    const params = new URLSearchParams({
      response_type: 'code',
      client_id: this.clientId,
      redirect_uri: this.redirectUri,
      code_challenge: codeChallenge,
      code_challenge_method: 'S256'
    });

    const authorizeUrl = `${this.authorizeBase}?${params.toString()}`;

    // Full-page redirect
    window.location.href = authorizeUrl;
  }

  // Exchange authorization code for token using the stored code_verifier
  async exchangeCodeForToken(code: string): Promise<void> {
    const codeVerifier = localStorage.getItem('sf_code_verifier');
    if (!codeVerifier) {
      throw new Error('Missing code_verifier in storage. Cannot exchange code.');
    }

    const body = new HttpParams()
      .set('grant_type', 'authorization_code')
      .set('code', code)
      .set('client_id', this.clientId)
      .set('redirect_uri', this.redirectUri)
      .set('code_verifier', codeVerifier);

    const headers = new HttpHeaders({
      'Content-Type': 'application/x-www-form-urlencoded'
    });

    const tokenResp = await this.http
      .post<TokenResponse>(this.tokenEndpoint, body.toString(), { headers })
      .toPromise();

    if (!tokenResp?.access_token || !tokenResp?.instance_url) {
      throw new Error('Invalid token response from Salesforce.');
    }

    // Persist
    this.accessToken.set(tokenResp.access_token);
    this.instanceUrl.set(tokenResp.instance_url);
    localStorage.setItem('sf_access_token', tokenResp.access_token);
    localStorage.setItem('sf_instance_url', tokenResp.instance_url);

    // Cleanup one-time verifier
    localStorage.removeItem('sf_code_verifier');
  }

  // Fetch Accounts
  async getAccounts(limit = 100): Promise<AccountRecord[]> {
    const token = this.accessToken();
    const instance = this.instanceUrl();
    if (!token || !instance) {
      throw new Error('Not authenticated. Missing token or instance URL.');
    }

    const soql = `SELECT Id, Name, Type FROM Account LIMIT ${limit}`;
    const url = `${instance}/services/data/v59.0/query`;

    const params = new HttpParams().set('q', soql);
    const headers = new HttpHeaders({
      Authorization: `Bearer ${token}`
    });

    const resp = await this.http
      .get<{ totalSize: number; records: AccountRecord[] }>(url, { headers, params })
      .toPromise();

    return resp?.records ?? [];
  }

  // Helper: parse auth code from the URL
  getAuthCodeFromUrl(): string | null {
    const url = new URL(window.location.href);
    return url.searchParams.get('code');
  }

  // Helper: clear stored auth
  logout(): void {
    this.accessToken.set(null);
    this.instanceUrl.set(null);
    localStorage.removeItem('sf_access_token');
    localStorage.removeItem('sf_instance_url');
    localStorage.removeItem('sf_code_verifier');
    // Note: This does not revoke token on Salesforce side.
  }
}
