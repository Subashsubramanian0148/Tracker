import { Module } from '@nestjs/common';
import { AccountsService } from './accounts.service';
import { AdminUsersController } from './admin-users.controller';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';

@Module({
  controllers: [AuthController, AdminUsersController],
  providers: [AuthService, AccountsService],
})
export class AuthModule {}
