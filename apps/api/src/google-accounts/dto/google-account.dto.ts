import { IsEmail, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class CreateGoogleAccountDto {
  @IsOptional()
  @IsString()
  @MaxLength(50)
  name?: string;

  @IsEmail()
  @MaxLength(100)
  email: string;

  // 2FA 密钥（base32，可带空格分组）；只在添加时提交，加密保存，不回显
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  totpSecret: string;
}

export class UpdateGoogleAccountDto {
  @IsOptional()
  @IsString()
  @MaxLength(50)
  name?: string;

  @IsOptional()
  @IsEmail()
  @MaxLength(100)
  email?: string;

  // 留空表示保留原密钥
  @IsOptional()
  @IsString()
  @MaxLength(200)
  totpSecret?: string;
}
