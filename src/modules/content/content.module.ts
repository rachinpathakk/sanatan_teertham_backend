import { Module } from '@nestjs/common';
import { SequelizeModule } from '@nestjs/sequelize';

import {
  ArticlesAdminController,
  CategoriesAdminController,
} from './controllers/content-admin.controller';
import { ContentPublicController } from './controllers/content-public.controller';
import {
  TestimonialsAdminController,
  TestimonialsPublicController,
} from './controllers/testimonials.controller';
import { Article } from './models/article.model';
import { ArticleCategory } from './models/article-category.model';
import { Category } from './models/category.model';
import { Page } from './models/page.model';
import { Testimonial } from './models/testimonial.model';
import { ArticlesService } from './services/articles.service';
import { CategoriesService } from './services/categories.service';
import { PagesService } from './services/pages.service';
import { TestimonialsService } from './services/testimonials.service';

/** Insights & Stories articles, their categories, the texts of built-in pages and testimonials. Media comes from the global MediaModule. */
@Module({
  imports: [
    SequelizeModule.forFeature([
      Page,
      Article,
      Category,
      ArticleCategory,
      Testimonial,
    ]),
  ],
  controllers: [
    ArticlesAdminController,
    CategoriesAdminController,
    ContentPublicController,
    TestimonialsPublicController,
    TestimonialsAdminController,
  ],
  providers: [
    PagesService,
    ArticlesService,
    CategoriesService,
    TestimonialsService,
  ],
  exports: [ArticlesService, TestimonialsService],
})
export class ContentModule {}
