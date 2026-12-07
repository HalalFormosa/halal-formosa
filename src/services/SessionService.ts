// src/services/SessionService.ts
import { v4 as uuidv4 } from 'uuid'

const INSTALL_ID_KEY = 'hf_install_id'

class SessionService {
    private static sessionId: string | null = null
    private static installId: string | null = null

    static getSessionId(): string {
        if (!this.sessionId) {
            this.sessionId = uuidv4()
        }
        return this.sessionId
    }

    static resetSession() {
        this.sessionId = uuidv4()
    }

    /**
     * A random id that stays the same for this app install (until the app's data is cleared).
     * The session id changes on every app open, so this is what links a guest's events across
     * opens to the account they later create: install → first open → scan tap → sign-up.
     * It is random, holds nothing about the person, and is never sent anywhere but activity_log.
     */
    static getInstallId(): string {
        if (this.installId) return this.installId
        let id: string | null = null
        try { id = localStorage.getItem(INSTALL_ID_KEY) } catch { /* storage unavailable */ }
        if (!id) {
            id = uuidv4()
            try { localStorage.setItem(INSTALL_ID_KEY, id) } catch { /* keep it for this run only */ }
        }
        this.installId = id
        return id
    }
}

export default SessionService
