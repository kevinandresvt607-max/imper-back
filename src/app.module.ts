import { Module } from '@nestjs/common';
import { DatabasePort } from './shared/domain/ports/database.port';
import { DatabaseService } from './shared/infrastructure/persistence/database.service';
import { RpcController } from './rpc/infrastructure/http/rpc.controller';
import { RpcService } from './rpc/application/rpc.service';
import { WhatsAppController } from './whatsapp/infrastructure/http/whatsapp.controller';
import { WhatsAppService } from './whatsapp/application/whatsapp.service';
import { WhatsAppDatabasePort } from './whatsapp/domain/ports/whatsapp-database.port';
import { WhatsAppDatabaseService } from './whatsapp/infrastructure/persistence/whatsapp-database.service';
import { BotService } from './whatsapp/application/bot.service';
import { FirebaseAuthService } from './shared/infrastructure/firebase/firebase-auth.service';

@Module({
  controllers: [RpcController, WhatsAppController],
  providers: [
    DatabaseService,
    { provide: DatabasePort, useExisting: DatabaseService },
    FirebaseAuthService,
    RpcService,
    WhatsAppDatabaseService,
    { provide: WhatsAppDatabasePort, useExisting: WhatsAppDatabaseService },
    BotService,
    WhatsAppService,
  ],
})
export class AppModule {}
