import { Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClientModule } from '@angular/common/http';
import { AuthService, AccountRecord } from './auth.service';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, HttpClientModule],
  templateUrl: './app.component.html'
})
export class AppComponent {
  private auth = inject(AuthService);

  // UI state
  accounts = signal<AccountRecord[]>([]);
  loading = signal(false);
  error = signal<string | null>(null);

  get isLoggedIn(): boolean {
    return !!this.auth.accessToken();
  }

  async ngOnInit() {
    const code = this.auth.getAuthCodeFromUrl();
    if (code && !this.auth.accessToken()) {
      this.loading.set(true);
      this.error.set(null);
      try {
        await this.auth.exchangeCodeForToken(code);
        // Remove code from URL to clean state
        const url = new URL(window.location.href);
        url.searchParams.delete('code');
        window.history.replaceState({}, document.title, url.toString());
      } catch (e: any) {
        this.error.set(e?.message ?? 'Failed to exchange code');
      } finally {
        this.loading.set(false);
      }
    }
  }

  async login() {
    this.error.set(null);
    await this.auth.login();
  }

  async fetchAccounts() {
    this.loading.set(true);
    this.error.set(null);
    try {
      const records = await this.auth.getAccounts(100);
      this.accounts.set(records);
    } catch (e: any) {
      this.error.set(e?.message ?? 'Failed to fetch accounts');
    } finally {
      this.loading.set(false);
    }
  }

  logout() {
    this.auth.logout();
    this.accounts.set([]);
  }
}
