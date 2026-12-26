import { IsJWT, IsString, Length, MaxLength } from 'class-validator';

export class GoogleSignInDto {
  /** The ID token that Google gives to the sign-in page. */
  @IsJWT()
  @MaxLength(4096)
  credential!: string;

  /** Made by the page for this one sign-in, and repeated by Google in the token. */
  @IsString()
  @Length(16, 128)
  nonce!: string;
}
