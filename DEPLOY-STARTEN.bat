@echo off
title vbv.agenticit.ch - EINZIGES Deploy-Rohr
echo.
echo Rohr: nur VBV White -^> vbv.agenticit.ch
echo Alte Bundles sind gesperrt. Kein zweiter schwarzer Balken.
echo.
cd /d "G:\Geteilte Ablagen\AgenticIT\Kunden\vbv-id\VBV White"
powershell -NoProfile -ExecutionPolicy Bypass -File "G:\Geteilte Ablagen\AgenticIT\Kunden\vbv-id\VBV White\deploy-atomar.ps1"
echo.
pause
