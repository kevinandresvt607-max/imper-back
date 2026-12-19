"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.FirebaseAuthService = void 0;
const common_1 = require("@nestjs/common");
let FirebaseAuthService = class FirebaseAuthService {
    endpoint(action) {
        const apiKey = process.env.FIREBASE_API_KEY?.trim();
        if (!apiKey)
            throw new common_1.ServiceUnavailableException('Firebase Auth no está configurado en el servidor.');
        const emulator = process.env.FIREBASE_AUTH_EMULATOR_HOST?.trim();
        let base = 'https://identitytoolkit.googleapis.com/v1';
        if (emulator) {
            try {
                const url = new URL(emulator.includes('://') ? emulator : `http://${emulator}`);
                if (url.protocol !== 'http:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
                    throw new Error('host inválido');
                }
                base = `${url.origin}/identitytoolkit.googleapis.com/v1`;
            }
            catch {
                throw new common_1.ServiceUnavailableException('FIREBASE_AUTH_EMULATOR_HOST no es válido.');
            }
        }
        return `${base}/${action}?key=${encodeURIComponent(apiKey)}`;
    }
    async request(action, data) {
        let response;
        try {
            response = await fetch(this.endpoint(action), {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(data),
                signal: AbortSignal.timeout(10000),
            });
        }
        catch (error) {
            if (error?.name === 'TimeoutError' || error?.name === 'AbortError') {
                throw new common_1.ServiceUnavailableException('Firebase Auth no respondió a tiempo.');
            }
            if (error instanceof common_1.ServiceUnavailableException)
                throw error;
            throw new common_1.ServiceUnavailableException('No se pudo conectar con Firebase Auth.');
        }
        let result;
        try {
            result = await response.json();
        }
        catch {
            throw new common_1.ServiceUnavailableException('Firebase Auth devolvió una respuesta no válida.');
        }
        if (!response.ok) {
            const error = new Error(result.error?.message || `HTTP_${response.status}`);
            error.name = 'FirebaseAuthError';
            throw error;
        }
        return result;
    }
    async signIn(email, password) {
        try {
            return await this.request('accounts:signInWithPassword', {
                email,
                password,
                returnSecureToken: true,
            });
        }
        catch (error) {
            if (error?.name === 'FirebaseAuthError' &&
                ['EMAIL_NOT_FOUND', 'INVALID_PASSWORD', 'INVALID_LOGIN_CREDENTIALS', 'USER_DISABLED'].includes(error.message)) {
                throw new common_1.UnauthorizedException('Correo o contraseña incorrectos.');
            }
            throw error;
        }
    }
    async sendPasswordReset(email) {
        try {
            await this.request('accounts:sendOobCode', {
                requestType: 'PASSWORD_RESET',
                email,
            });
        }
        catch (error) {
            if (error?.name === 'FirebaseAuthError' && error.message === 'EMAIL_NOT_FOUND')
                return;
            throw error;
        }
    }
    async createAccount(email, password, displayName) {
        let identity;
        try {
            identity = await this.request('accounts:signUp', {
                email,
                password,
                displayName,
                returnSecureToken: true,
            });
        }
        catch (error) {
            if (error?.name === 'FirebaseAuthError' && error.message === 'EMAIL_EXISTS') {
                throw new common_1.BadRequestException('Ya existe una cuenta de Firebase con ese correo.');
            }
            if (error?.name === 'FirebaseAuthError' && error.message === 'WEAK_PASSWORD') {
                throw new common_1.BadRequestException('La contraseña debe tener al menos 6 caracteres.');
            }
            throw error;
        }
        try {
            await this.request('accounts:sendOobCode', {
                requestType: 'VERIFY_EMAIL',
                idToken: identity.idToken,
            });
        }
        catch (error) {
            try {
                await this.request('accounts:delete', { idToken: identity.idToken });
            }
            catch (cleanupError) {
                console.error(`No se pudo revertir la cuenta Firebase incompleta: ${cleanupError.message}`);
            }
            throw error;
        }
        return identity;
    }
    async deleteAccount(idToken) {
        await this.request('accounts:delete', { idToken });
    }
    async changePassword(email, oldPassword, newPassword) {
        const identity = await this.signIn(email, oldPassword);
        return this.request('accounts:update', {
            idToken: identity.idToken,
            password: newPassword,
            returnSecureToken: true,
        });
    }
};
exports.FirebaseAuthService = FirebaseAuthService;
exports.FirebaseAuthService = FirebaseAuthService = __decorate([
    (0, common_1.Injectable)()
], FirebaseAuthService);
//# sourceMappingURL=firebase-auth.service.js.map