import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { AuthGuard } from '../auth/auth.guard';
import { OrganizationGuard, type ScopedRequest } from '../organizations/organization.guard';
import { RequirePermission } from '../organizations/permissions';
import {
  CreateKnowledgeArticleDto,
  CreateKnowledgeCategoryDto,
  CreateKnowledgeTagDto,
  KnowledgeFeedbackDto,
  ListKnowledgeQueryDto,
  ListPublicKnowledgeQueryDto,
  PublicKnowledgeArticleQueryDto,
  UpdateKnowledgeArticleDto,
} from './knowledge.dto';
import { KnowledgeService } from './knowledge.service';
import { KnowledgeSourceService, MAX_KNOWLEDGE_SOURCE_BYTES } from './knowledge-source.service';

@Controller('api/v1/organizations/:organizationId/knowledge')
@UseGuards(AuthGuard, OrganizationGuard)
export class KnowledgeController {
  constructor(
    private readonly knowledge: KnowledgeService,
    private readonly sources: KnowledgeSourceService,
  ) {}

  @Get('articles/:articleId/sources')
  @RequirePermission('knowledge.read')
  sourcesList(@Req() request: ScopedRequest, @Param('articleId', ParseUUIDPipe) articleId: string) {
    return this.sources.list(request.membership.organizationId, articleId);
  }

  @Post('articles/:articleId/sources')
  @RequirePermission('knowledge.manage')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: MAX_KNOWLEDGE_SOURCE_BYTES, files: 1, fields: 0 },
    }),
  )
  uploadSource(
    @Req() request: ScopedRequest,
    @Param('articleId', ParseUUIDPipe) articleId: string,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    return this.sources.upload(request.membership.organizationId, articleId, file);
  }

  @Get('articles')
  @RequirePermission('knowledge.read')
  list(@Req() request: ScopedRequest, @Query() query: ListKnowledgeQueryDto) {
    return this.knowledge.listStaff(request.membership.organizationId, query);
  }

  @Get('articles/:articleId/preview')
  @RequirePermission('knowledge.read')
  preview(@Req() request: ScopedRequest, @Param('articleId', ParseUUIDPipe) articleId: string) {
    return this.knowledge.getStaff(request.membership.organizationId, articleId);
  }

  @Get('articles/:articleId/versions')
  @RequirePermission('knowledge.read')
  versions(@Req() request: ScopedRequest, @Param('articleId', ParseUUIDPipe) articleId: string) {
    return this.knowledge.versions(request.membership.organizationId, articleId);
  }

  @Get('articles/:articleId')
  @RequirePermission('knowledge.read')
  get(@Req() request: ScopedRequest, @Param('articleId', ParseUUIDPipe) articleId: string) {
    return this.knowledge.getStaff(request.membership.organizationId, articleId);
  }

  @Post('articles')
  @RequirePermission('knowledge.manage')
  create(@Req() request: ScopedRequest, @Body() body: CreateKnowledgeArticleDto) {
    return this.knowledge.create(request.membership.organizationId, body);
  }

  @Patch('articles/:articleId')
  @RequirePermission('knowledge.manage')
  update(
    @Req() request: ScopedRequest,
    @Param('articleId', ParseUUIDPipe) articleId: string,
    @Body() body: UpdateKnowledgeArticleDto,
  ) {
    return this.knowledge.update(request.membership.organizationId, articleId, body);
  }

  @Post('articles/:articleId/publish')
  @RequirePermission('knowledge.manage')
  publish(@Req() request: ScopedRequest, @Param('articleId', ParseUUIDPipe) articleId: string) {
    return this.knowledge.publish(request.membership.organizationId, articleId);
  }

  @Post('articles/:articleId/archive')
  @RequirePermission('knowledge.manage')
  archive(@Req() request: ScopedRequest, @Param('articleId', ParseUUIDPipe) articleId: string) {
    return this.knowledge.archive(request.membership.organizationId, articleId);
  }

  @Delete('articles/:articleId')
  @RequirePermission('knowledge.manage')
  remove(@Req() request: ScopedRequest, @Param('articleId', ParseUUIDPipe) articleId: string) {
    return this.knowledge.remove(request.membership.organizationId, articleId);
  }

  @Get('categories')
  @RequirePermission('knowledge.read')
  categories(@Req() request: ScopedRequest) {
    return this.knowledge.categories(request.membership.organizationId);
  }

  @Post('categories')
  @RequirePermission('knowledge.manage')
  createCategory(@Req() request: ScopedRequest, @Body() body: CreateKnowledgeCategoryDto) {
    return this.knowledge.createCategory(request.membership.organizationId, body);
  }

  @Delete('categories/:categoryId')
  @RequirePermission('knowledge.manage')
  deleteCategory(
    @Req() request: ScopedRequest,
    @Param('categoryId', ParseUUIDPipe) categoryId: string,
  ) {
    return this.knowledge.deleteCategory(request.membership.organizationId, categoryId);
  }

  @Get('tags')
  @RequirePermission('knowledge.read')
  tags(@Req() request: ScopedRequest) {
    return this.knowledge.tags(request.membership.organizationId);
  }

  @Post('tags')
  @RequirePermission('knowledge.manage')
  createTag(@Req() request: ScopedRequest, @Body() body: CreateKnowledgeTagDto) {
    return this.knowledge.createTag(request.membership.organizationId, body);
  }

  @Delete('tags/:tagId')
  @RequirePermission('knowledge.manage')
  deleteTag(@Req() request: ScopedRequest, @Param('tagId', ParseUUIDPipe) tagId: string) {
    return this.knowledge.deleteTag(request.membership.organizationId, tagId);
  }
}

@Controller('api/v1/public/organizations/:organizationSlug/knowledge')
export class PublicKnowledgeController {
  constructor(private readonly knowledge: KnowledgeService) {}

  @Get('categories')
  categories(
    @Param('organizationSlug') organizationSlug: string,
    @Query() query: PublicKnowledgeArticleQueryDto,
  ) {
    return this.knowledge.publicCategories(organizationSlug, query.locale);
  }

  @Get('locales')
  locales(@Param('organizationSlug') organizationSlug: string) {
    return this.knowledge.publicLocales(organizationSlug);
  }

  @Get('articles')
  list(
    @Param('organizationSlug') organizationSlug: string,
    @Query() query: ListPublicKnowledgeQueryDto,
  ) {
    return this.knowledge.listPublic(organizationSlug, query);
  }

  @Get('articles/:articleSlug')
  get(
    @Param('organizationSlug') organizationSlug: string,
    @Param('articleSlug') articleSlug: string,
    @Query() query: PublicKnowledgeArticleQueryDto,
  ) {
    return this.knowledge.getPublic(organizationSlug, articleSlug, query.locale);
  }

  @Post('articles/:articleSlug/feedback')
  feedback(
    @Param('organizationSlug') organizationSlug: string,
    @Param('articleSlug') articleSlug: string,
    @Body() body: KnowledgeFeedbackDto,
    @Query() query: PublicKnowledgeArticleQueryDto,
  ) {
    return this.knowledge.vote(
      organizationSlug,
      articleSlug,
      body.voterId,
      body.helpful,
      query.locale,
    );
  }
}
