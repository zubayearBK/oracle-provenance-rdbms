"""Pydantic request and response models for the CSE464 Provenance API."""

from pydantic import BaseModel, Field


class StudentCreate(BaseModel):
    student_id: int = Field(..., gt=0)
    student_name: str = Field(..., min_length=1, max_length=60)


class WorkshopCreate(BaseModel):
    workshop_id: int = Field(..., gt=0)
    title: str = Field(..., min_length=1, max_length=60)


class WorkshopTitleUpdate(BaseModel):
    title: str = Field(..., min_length=1, max_length=60)


class WorkshopCancelRequest(BaseModel):
    reason: str = Field(..., min_length=1, max_length=100)


class BookingCreate(BaseModel):
    workshop_id: int = Field(..., gt=0)
    student_id: int = Field(..., gt=0)
