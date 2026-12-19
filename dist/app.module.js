"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AppModule = void 0;
const common_1 = require("@nestjs/common");
const database_port_1 = require("./shared/domain/ports/database.port");
const database_service_1 = require("./shared/infrastructure/persistence/database.service");
const rpc_controller_1 = require("./rpc/infrastructure/http/rpc.controller");
const rpc_service_1 = require("./rpc/application/rpc.service");
const whatsapp_controller_1 = require("./whatsapp/infrastructure/http/whatsapp.controller");
const whatsapp_service_1 = require("./whatsapp/application/whatsapp.service");
const whatsapp_database_port_1 = require("./whatsapp/domain/ports/whatsapp-database.port");
const whatsapp_database_service_1 = require("./whatsapp/infrastructure/persistence/whatsapp-database.service");
const bot_service_1 = require("./whatsapp/application/bot.service");
const firebase_auth_service_1 = require("./shared/infrastructure/firebase/firebase-auth.service");
let AppModule = class AppModule {
};
exports.AppModule = AppModule;
exports.AppModule = AppModule = __decorate([
    (0, common_1.Module)({
        controllers: [rpc_controller_1.RpcController, whatsapp_controller_1.WhatsAppController],
        providers: [
            database_service_1.DatabaseService,
            { provide: database_port_1.DatabasePort, useExisting: database_service_1.DatabaseService },
            firebase_auth_service_1.FirebaseAuthService,
            rpc_service_1.RpcService,
            whatsapp_database_service_1.WhatsAppDatabaseService,
            { provide: whatsapp_database_port_1.WhatsAppDatabasePort, useExisting: whatsapp_database_service_1.WhatsAppDatabaseService },
            bot_service_1.BotService,
            whatsapp_service_1.WhatsAppService,
        ],
    })
], AppModule);
//# sourceMappingURL=app.module.js.map