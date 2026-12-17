import {
  BadRequestException,
  Controller,
  Post,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Roles } from '../../common/decorators/roles.decorator';
import { detectImageType } from './image-signature';
import { FileStorage } from './storage/file-storage';

const MAX_FILES = 8;
const MAX_BYTES = 5 * 1024 * 1024;

@ApiTags('uploads')
@ApiBearerAuth()
@Roles('agent')
@Controller('uploads')
export class UploadsController {
  constructor(private readonly storage: FileStorage) {}

  /** Up to 8 JPEG/PNG/WebP images, 5 MB each. Returns URLs to put in a listing's `images`. */
  @Post('images')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: { files: { type: 'array', items: { type: 'string', format: 'binary' } } },
    },
  })
  @UseInterceptors(FilesInterceptor('files', MAX_FILES, { limits: { fileSize: MAX_BYTES } }))
  async upload(@UploadedFiles() files: Express.Multer.File[] | undefined): Promise<{ urls: string[] }> {
    if (!files?.length) throw new BadRequestException('Attach at least one image in the "files" field');

    const checked = files.map((file) => {
      const extension = detectImageType(file.buffer);
      if (!extension) throw new BadRequestException(`${file.originalname} is not a JPEG, PNG or WebP image`);
      return { buffer: file.buffer, extension };
    });
    return { urls: await Promise.all(checked.map((file) => this.storage.save(file))) };
  }
}
