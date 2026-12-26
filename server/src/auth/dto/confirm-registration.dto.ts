import { IsUUID, Matches } from 'class-validator';

export class ConfirmRegistrationDto {
  @IsUUID()
  registrationId!: string;

  @Matches(/^\d{6}$/, { message: 'code must have 6 digits' })
  code!: string;
}
