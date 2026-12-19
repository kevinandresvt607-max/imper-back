import { BadRequestException, Injectable, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';

type FirebaseIdentity = {
  localId: string;
  email: string;
  emailVerified?: boolean;
  idToken: string;
};

type IdentityToolkitResponse = FirebaseIdentity & {
  refreshToken?: string;
  expiresIn?: string;
};

type IdentityToolkitError = {
  error?: {
    message?: string;
  };
};

@Injectable()
export class FirebaseAuthService {
  private endpoint(action: string): string {
    const apiKey = process.env.FIREBASE_API_KEY?.trim();
    if (!apiKey) throw new ServiceUnavailableException('Firebase Auth no está configurado en el servidor.');
    const emulator = process.env.FIREBASE_AUTH_EMULATOR_HOST?.trim();
    let base = 'https://identitytoolkit.googleapis.com/v1';
    if (emulator) {
      try {
        const url = new URL(emulator.includes('://') ? emulator : `http://${emulator}`);
        if (url.protocol !== 'http:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
          throw new Error('host inválido');
        }
        base = `${url.origin}/identitytoolkit.googleapis.com/v1`;
      } catch {
        throw new ServiceUnavailableException('FIREBASE_AUTH_EMULATOR_HOST no es válido.');
      }
    }
    return `${base}/${action}?key=${encodeURIComponent(apiKey)}`;
  }

  private async request<T extends object>(action: string, data: Record<string, unknown>): Promise<T> {
    let response: Response;
    try {
      response = await fetch(this.endpoint(action), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
        signal: AbortSignal.timeout(10000),
      });
    } catch (error: any) {
      if (error?.name === 'TimeoutError' || error?.name === 'AbortError') {
        throw new ServiceUnavailableException('Firebase Auth no respondió a tiempo.');
      }
      if (error instanceof ServiceUnavailableException) throw error;
      throw new ServiceUnavailableException('No se pudo conectar con Firebase Auth.');
    }

    let result: T & IdentityToolkitError;
    try {
      result = await response.json() as T & IdentityToolkitError;
    } catch {
      throw new ServiceUnavailableException('Firebase Auth devolvió una respuesta no válida.');
    }
    if (!response.ok) {
      const error = new Error(result.error?.message || `HTTP_${response.status}`);
      error.name = 'FirebaseAuthError';
      throw error;
    }
    return result;
  }

  async signIn(email: string, password: string): Promise<FirebaseIdentity> {
    try {
      return await this.request<IdentityToolkitResponse>('accounts:signInWithPassword', {
        email,
        password,
        returnSecureToken: true,
      });
    } catch (error: any) {
      if (error?.name === 'FirebaseAuthError' &&
          ['EMAIL_NOT_FOUND', 'INVALID_PASSWORD', 'INVALID_LOGIN_CREDENTIALS', 'USER_DISABLED'].includes(error.message)) {
        throw new UnauthorizedException('Correo o contraseña incorrectos.');
      }
      throw error;
    }
  }

  async sendPasswordReset(email: string): Promise<void> {
    try {
      await this.request('accounts:sendOobCode', {
        requestType: 'PASSWORD_RESET',
        email,
      });
    } catch (error: any) {
      if (error?.name === 'FirebaseAuthError' && error.message === 'EMAIL_NOT_FOUND') return;
      throw error;
    }
  }

  async createAccount(email: string, password: string, displayName: string): Promise<FirebaseIdentity> {
    let identity: IdentityToolkitResponse;
    try {
      identity = await this.request<IdentityToolkitResponse>('accounts:signUp', {
        email,
        password,
        displayName,
        returnSecureToken: true,
      });
    } catch (error: any) {
      if (error?.name === 'FirebaseAuthError' && error.message === 'EMAIL_EXISTS') {
        throw new BadRequestException('Ya existe una cuenta de Firebase con ese correo.');
      }
      if (error?.name === 'FirebaseAuthError' && error.message === 'WEAK_PASSWORD') {
        throw new BadRequestException('La contraseña debe tener al menos 6 caracteres.');
      }
      throw error;
    }

    try {
      await this.request('accounts:sendOobCode', {
        requestType: 'VERIFY_EMAIL',
        idToken: identity.idToken,
      });
    } catch (error) {
      try {
        await this.request('accounts:delete', { idToken: identity.idToken });
      } catch (cleanupError: any) {
        console.error(`No se pudo revertir la cuenta Firebase incompleta: ${cleanupError.message}`);
      }
      throw error;
    }
    return identity;
  }

  async deleteAccount(idToken: string): Promise<void> {
    await this.request('accounts:delete', { idToken });
  }

  async changePassword(email: string, oldPassword: string, newPassword: string): Promise<FirebaseIdentity> {
    const identity = await this.signIn(email, oldPassword);
    return this.request<IdentityToolkitResponse>('accounts:update', {
      idToken: identity.idToken,
      password: newPassword,
      returnSecureToken: true,
    });
  }
}
