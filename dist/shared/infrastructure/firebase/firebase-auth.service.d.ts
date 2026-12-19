type FirebaseIdentity = {
    localId: string;
    email: string;
    emailVerified?: boolean;
    idToken: string;
};
export declare class FirebaseAuthService {
    private endpoint;
    private request;
    signIn(email: string, password: string): Promise<FirebaseIdentity>;
    sendPasswordReset(email: string): Promise<void>;
    createAccount(email: string, password: string, displayName: string): Promise<FirebaseIdentity>;
    deleteAccount(idToken: string): Promise<void>;
    changePassword(email: string, oldPassword: string, newPassword: string): Promise<FirebaseIdentity>;
}
export {};
